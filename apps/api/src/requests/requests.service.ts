import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import { parseRial, rialToString } from '../common/money.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { RequestKind, RequestPriority, RequestScope, RequestStatus, Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AUTO_CLOSE_DAYS,
  CATEGORIES,
  canManage,
  canMove,
  dueAt,
  DUPLICATE_DAYS,
  isOpen,
  isOverdue,
  isStaff,
  OPEN,
  PHOTO_MAX_BYTES,
  PHOTO_MIME,
  PHOTOS_PER_REQUEST,
  REOPEN_DAYS,
  STATUS_FA,
} from './policy.js';

type Tx = Prisma.TransactionClient;
const DAY = 86_400_000;

export interface CreateRequestInput {
  kind: RequestKind;
  category: string;
  scope: RequestScope;
  unitId?: string;
  location?: string;
  title: string;
  body?: string;
  priority?: RequestPriority;
  entryAllowed?: boolean;
  visitWindow?: string;
  /** file it even if an open common-area report looks like the same problem */
  force?: boolean;
}

export interface PlanInput {
  title: string;
  kind: RequestKind;
  category: string;
  location?: string;
  everyDays: number;
  firstDueAt: string;
  priority?: RequestPriority;
  assigneeId?: string;
  contractor?: string;
}

const include = {
  unit: { select: { id: true, number: true } },
  requester: { select: { id: true, displayName: true } },
  assignee: { select: { id: true, displayName: true } },
  plan: { select: { id: true, title: true } },
  _count: { select: { followers: true, photos: true } },
} satisfies Prisma.ServiceRequestInclude;

type Row = Prisma.ServiceRequestGetPayload<{ include: typeof include }>;

/** Who the caller is in one building, as far as requests care. */
interface Viewer {
  userId: string;
  roles: Role[];
  unitIds: string[];
}

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sms: SmsService,
    @Optional() private readonly inbox?: InboxService,
  ) {}

  // ---------- reading ----------

  async list(buildingId: string, userId: string, roles: Role[], filter: { state?: 'open' | 'done' | 'all'; mine?: boolean } = {}) {
    await this.sweep(buildingId);
    const v = await this.viewer(buildingId, userId, roles);
    const state = filter.state ?? 'all';
    const where: Prisma.ServiceRequestWhereInput = {
      buildingId,
      ...(state === 'open' ? { status: { in: [...OPEN] } } : state === 'done' ? { status: { in: ['DONE', 'CLOSED', 'CANCELED'] } } : {}),
      ...(filter.mine ? { OR: [{ requesterId: userId }, { followers: { some: { userId } } }, ...(v.unitIds.length ? [{ unitId: { in: v.unitIds } }] : [])] } : {}),
      ...(isStaff(roles) ? {} : { OR: this.visibleTo(v) }),
    };
    const rows = await this.prisma.serviceRequest.findMany({ where, include, orderBy: [{ createdAt: 'desc' }], take: 200 });
    const followed = new Set(
      (await this.prisma.requestFollower.findMany({ where: { userId, requestId: { in: rows.map((r) => r.id) } }, select: { requestId: true } })).map((f) => f.requestId),
    );
    return rows.map((r) => this.view(r, v, followed.has(r.id)));
  }

  async get(buildingId: string, id: string, userId: string, roles: Role[]) {
    await this.sweep(buildingId);
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.prisma.serviceRequest.findFirst({ where: { id, buildingId }, include });
    if (!r || !this.canSee(r, v)) throw new NotFoundException('درخواست پیدا نشد');
    const staff = isStaff(roles);
    const [events, photos, followed, staffIds] = await Promise.all([
      this.prisma.requestEvent.findMany({
        where: { requestId: id, ...(staff ? {} : { internal: false }) },
        orderBy: { createdAt: 'asc' },
        include: { actor: { select: { id: true, displayName: true } } },
      }),
      this.prisma.requestPhoto.findMany({ where: { requestId: id }, select: { id: true, mime: true, createdAt: true }, orderBy: { createdAt: 'asc' } }),
      this.prisma.requestFollower.findUnique({ where: { requestId_userId: { requestId: id, userId } } }),
      this.prisma.membership
        .findMany({ where: { buildingId, role: { in: ['MANAGER', 'BOARD', 'STAFF', 'ACCOUNTANT', 'ADMIN', 'LOBBY', 'TECHNICIAN'] } }, select: { userId: true } })
        .then((ms) => new Set(ms.map((m) => m.userId))),
    ]);
    return {
      ...this.view(r, v, !!followed),
      events: events.map((e) => ({
        id: e.id,
        kind: e.kind,
        status: e.status,
        note: e.note,
        internal: e.internal,
        createdAt: e.createdAt,
        // residents see who on the staff acted; a neighbour's name stays hidden
        actor: e.actor && (staff || e.actorId === userId || staffIds.has(e.actor.id)) ? { id: e.actor.id, displayName: e.actor.displayName } : null,
        byStaff: !!e.actorId && staffIds.has(e.actorId),
      })),
      photos,
      can: this.abilities(r, v),
    };
  }

  async stats(buildingId: string) {
    await this.sweep(buildingId);
    const now = new Date();
    const since = new Date(now.getTime() - 90 * DAY);
    const [open, done] = await Promise.all([
      this.prisma.serviceRequest.findMany({ where: { buildingId, status: { in: [...OPEN] } }, select: { dueAt: true, status: true, category: true, kind: true, priority: true } }),
      this.prisma.serviceRequest.findMany({ where: { buildingId, doneAt: { gte: since } }, select: { createdAt: true, doneAt: true, dueAt: true, rating: true } }),
    ]);
    const hours = done.map((d) => (d.doneAt!.getTime() - d.createdAt.getTime()) / 3600_000).sort((a, b) => a - b);
    const ratings = done.map((d) => d.rating).filter((x): x is number => x != null);
    const byCategory: Record<string, number> = {};
    for (const o of open) byCategory[`${o.kind}:${o.category}`] = (byCategory[`${o.kind}:${o.category}`] ?? 0) + 1;
    return {
      open: open.length,
      overdue: open.filter((o) => isOverdue(o, now)).length,
      urgent: open.filter((o) => o.priority === 'URGENT').length,
      done90: done.length,
      onTimePct: done.length ? Math.round((100 * done.filter((d) => d.doneAt! <= d.dueAt).length) / done.length) : null,
      medianHours: hours.length ? Math.round(hours[Math.floor((hours.length - 1) / 2)]) : null,
      rating: ratings.length ? Math.round((10 * ratings.reduce((a, b) => a + b, 0)) / ratings.length) / 10 : null,
      ratingCount: ratings.length,
      byCategory,
    };
  }

  async photo(buildingId: string, id: string, photoId: string, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.prisma.serviceRequest.findFirst({ where: { id, buildingId }, include });
    if (!r || !this.canSee(r, v)) throw new NotFoundException('درخواست پیدا نشد');
    const p = await this.prisma.requestPhoto.findFirst({ where: { id: photoId, requestId: id } });
    if (!p) throw new NotFoundException('عکس پیدا نشد');
    return { mime: p.mime, bytes: Buffer.from(p.bytes) };
  }

  // ---------- writing ----------

  async create(buildingId: string, input: CreateRequestInput, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    if (!(CATEGORIES[input.kind] as readonly string[]).includes(input.category)) throw new BadRequestException('دسته‌ی درخواست معتبر نیست');
    let unitId: string | null = null;
    if (input.scope === 'UNIT') {
      unitId = input.unitId ?? (v.unitIds.length === 1 ? v.unitIds[0] : null);
      if (!unitId) throw new BadRequestException('واحد را انتخاب کنید');
      if (!isStaff(roles) && !v.unitIds.includes(unitId)) throw new ForbiddenException('فقط برای واحد خودتان می‌توانید درخواست ثبت کنید');
      const unit = await this.prisma.unit.findFirst({ where: { id: unitId, buildingId } });
      if (!unit) throw new BadRequestException('واحد در این ساختمان نیست');
    } else if (!input.location?.trim()) {
      throw new BadRequestException('جای مشکل را بنویسید، مثلاً «لابی» یا «پارکینگ طبقه‌ی ۱-»');
    }
    // a resident may ask for URGENT, but only staff set it without a reason in the text
    const priority: RequestPriority = input.priority ?? 'NORMAL';
    const location = input.scope === 'COMMON' ? input.location!.trim() : null;

    if (input.scope === 'COMMON' && !input.force) {
      const same = await this.prisma.serviceRequest.findFirst({
        where: {
          buildingId,
          scope: 'COMMON',
          kind: input.kind,
          category: input.category,
          location: { equals: location!, mode: 'insensitive' },
          status: { in: [...OPEN] },
          createdAt: { gte: new Date(Date.now() - DUPLICATE_DAYS * DAY) },
        },
        include,
      });
      if (same) return { duplicateOf: this.view(same, v, false) };
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const number = await this.nextNumber(tx, buildingId);
      const now = new Date();
      const r = await tx.serviceRequest.create({
        data: {
          buildingId,
          number,
          kind: input.kind,
          category: input.category,
          scope: input.scope,
          unitId,
          location,
          title: input.title.trim(),
          body: input.body?.trim() || null,
          priority,
          dueAt: dueAt(now, priority),
          requesterId: userId,
          entryAllowed: input.scope === 'UNIT' && !!input.entryAllowed,
          visitWindow: input.visitWindow?.trim() || null,
          createdAt: now,
        },
        include,
      });
      await tx.requestEvent.create({ data: { requestId: r.id, actorId: userId, kind: 'created', status: 'RECEIVED' } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'request.create', targetType: 'ServiceRequest', targetId: r.id, payload: { number, kind: r.kind, priority } });
      return r;
    });
    return { request: this.view(created, v, false) };
  }

  /** "Me too" on a common-area report: the follower is told when it moves, and the count shows how many it affects. */
  async follow(buildingId: string, id: string, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    if (r.scope !== 'COMMON') throw new BadRequestException('فقط گزارش‌های مشاعات دنبال‌کردنی است');
    if (!isOpen(r.status)) throw new ConflictException('این گزارش دیگر باز نیست');
    if (r.requesterId === userId) return this.get(buildingId, id, userId, roles);
    await this.prisma.$transaction(async (tx) => {
      const had = await tx.requestFollower.findUnique({ where: { requestId_userId: { requestId: id, userId } } });
      if (had) return;
      await tx.requestFollower.create({ data: { requestId: id, userId, unitId: v.unitIds[0] ?? null } });
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'follow' } });
    });
    return this.get(buildingId, id, userId, roles);
  }

  async move(buildingId: string, id: string, to: RequestStatus, note: string | undefined, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    if (to === 'CANCELED' && r.requesterId === userId && r.status === 'RECEIVED') {
      // the requester may withdraw a report nobody has picked up yet
    } else if (!canMove(r.status, to, roles, r.assigneeId === userId)) {
      throw new ForbiddenException(`از «${STATUS_FA[r.status]}» به «${STATUS_FA[to]}» با نقش شما ممکن نیست`);
    }
    if (to === 'CANCELED' && (!note || note.trim().length < 5)) throw new BadRequestException('دلیل لغو را بنویسید');
    await this.prisma.$transaction(async (tx) => {
      // compare-and-set on status: two people moving the same request cannot both win
      const now = new Date();
      const res = await tx.serviceRequest.updateMany({
        where: { id, status: r.status },
        data: { status: to, ...(to === 'DONE' ? { doneAt: now } : {}), ...(to === 'CANCELED' ? { closedAt: now } : {}) },
      });
      if (res.count !== 1) throw new ConflictException('این درخواست همین حالا تغییر کرد؛ صفحه را تازه کنید');
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'status', status: to, note: note?.trim() || null } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'request.move', targetType: 'ServiceRequest', targetId: id, payload: { from: r.status, to } });
    });
    await this.tell(id, to === 'DONE' ? `کار درخواست ${r.number} انجام شد. اگر درست شده، در اُرُسی تأیید کنید.` : `درخواست ${r.number}: ${STATUS_FA[to]}`, userId);
    // The person on the job closed it: the manager hears at once, not at the next look at the desk.
    if (to === 'DONE' && !canManage(roles))
      await this.inbox?.toRoles(buildingId, { in: ['MANAGER'] }, { kind: 'request', refType: 'request', refId: id, link: `/requests/${id}`, title: `کار انجام شد: ${r.title}`, body: `#${r.number}${note?.trim() ? ` · ${note.trim()}` : ''}` }, undefined, userId);
    return this.get(buildingId, id, userId, roles);
  }

  async assign(buildingId: string, id: string, input: { assigneeId?: string; contractor?: string; contractorPhone?: string; note?: string }, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('ارجاع کار با مدیر ساختمان است');
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    if (!isOpen(r.status)) throw new ConflictException('این درخواست دیگر باز نیست');
    if (!input.assigneeId && !input.contractor?.trim()) throw new BadRequestException('یک نفر از کارکنان یا نام پیمانکار را بدهید');
    if (input.assigneeId) {
      const m = await this.prisma.membership.findFirst({ where: { buildingId, userId: input.assigneeId, role: { in: ['STAFF', 'TECHNICIAN', 'MANAGER'] } } });
      if (!m) throw new BadRequestException('این شخص جزو کارکنان، تکنسین‌ها یا مدیران این ساختمان نیست');
    }
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.serviceRequest.updateMany({
        where: { id, status: r.status },
        data: { status: 'ASSIGNED', assigneeId: input.assigneeId ?? null, contractor: input.contractor?.trim() || null, contractorPhone: input.contractorPhone?.trim() || null },
      });
      if (res.count !== 1) throw new ConflictException('این درخواست همین حالا تغییر کرد؛ صفحه را تازه کنید');
      const who = input.contractor?.trim() || (await tx.user.findUnique({ where: { id: input.assigneeId! } }))?.displayName || 'کارکنان ساختمان';
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'assign', status: 'ASSIGNED', note: [who, input.note?.trim()].filter(Boolean).join(' · ') } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'request.assign', targetType: 'ServiceRequest', targetId: id, payload: { assigneeId: input.assigneeId ?? null, contractor: input.contractor ?? null } });
    });
    if (input.assigneeId) {
      const u = await this.prisma.user.findUnique({ where: { id: input.assigneeId } });
      if (u) await this.sms.notify(u.phone, `کار تازه در اُرُسی: درخواست ${r.number}، ${r.title}`);
      const unitNo = r.unitId ? (await this.prisma.unit.findUnique({ where: { id: r.unitId }, select: { number: true } }))?.number : null;
      const where = r.scope === 'COMMON' ? r.location : unitNo ? `واحد ${unitNo}` : null;
      await this.inbox?.toUsers(buildingId, [input.assigneeId], {
        kind: 'job', urgent: r.priority === 'URGENT', refType: 'request', refId: id, link: `/requests/${id}`,
        title: `کار تازه برای شما: ${r.title}`,
        body: [`#${r.number}`, where, r.entryAllowed ? 'اجازهٔ ورود دارد' : null, r.visitWindow, input.note?.trim()].filter(Boolean).join(' · '),
      });
    }
    await this.tell(id, `درخواست ${r.number} ارجاع شد.`, userId);
    return this.get(buildingId, id, userId, roles);
  }

  async setPriority(buildingId: string, id: string, priority: RequestPriority, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('تعیین اولویت با مدیر ساختمان است');
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    if (!isOpen(r.status)) throw new ConflictException('این درخواست دیگر باز نیست');
    if (r.priority === priority) return this.get(buildingId, id, userId, roles);
    await this.prisma.$transaction(async (tx) => {
      await tx.serviceRequest.update({ where: { id }, data: { priority, dueAt: dueAt(r.createdAt, priority) } });
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'priority', note: priority } });
    });
    return this.get(buildingId, id, userId, roles);
  }

  async note(buildingId: string, id: string, text: string, internal: boolean, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    const staff = isStaff(roles);
    if (internal && !staff) throw new ForbiddenException('یادداشت داخلی فقط برای کارکنان است');
    if (!staff && !(await this.isParty(r, v))) throw new ForbiddenException('فقط ثبت‌کننده، اهل همان واحد یا دنبال‌کنندگان می‌توانند پیام بگذارند');
    if (r.status === 'CANCELED') throw new ConflictException('این درخواست لغو شده است');
    await this.prisma.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'note', note: text.trim(), internal } });
    if (!internal && staff) await this.tell(id, `پیام تازه روی درخواست ${r.number}`, userId);
    return this.get(buildingId, id, userId, roles);
  }

  /** The requester (or anyone in the same unit) confirms the work, with a 1–5 rating. */
  async close(buildingId: string, id: string, rating: number, feedback: string | undefined, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    if (r.status !== 'DONE') throw new ConflictException('فقط کاری که «انجام شد» خورده تأییدکردنی است');
    if (!(await this.canConfirm(r, v))) throw new ForbiddenException('تأیید با کسی است که درخواست را ثبت کرده است');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new BadRequestException('امتیاز از ۱ تا ۵ است');
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.serviceRequest.updateMany({ where: { id, status: 'DONE' }, data: { status: 'CLOSED', closedAt: new Date(), rating, feedback: feedback?.trim() || null } });
      if (res.count !== 1) throw new ConflictException('این درخواست همین حالا تغییر کرد؛ صفحه را تازه کنید');
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'rate', status: 'CLOSED', note: [`${rating}/5`, feedback?.trim()].filter(Boolean).join(' · ') } });
    });
    return this.get(buildingId, id, userId, roles);
  }

  /** "Still broken": back to REVIEWING, within REOPEN_DAYS of the work being done or closed. */
  async reopen(buildingId: string, id: string, reason: string, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    if (r.status !== 'DONE' && r.status !== 'CLOSED') throw new ConflictException('این درخواست هنوز باز است');
    if (!(await this.canConfirm(r, v))) throw new ForbiddenException('بازکردن دوباره با کسی است که درخواست را ثبت کرده است');
    const since = (r.closedAt ?? r.doneAt ?? r.createdAt).getTime();
    if (Date.now() - since > REOPEN_DAYS * DAY) throw new ConflictException(`بیش از ${REOPEN_DAYS} روز گذشته است؛ درخواست تازه ثبت کنید`);
    if (reason.trim().length < 5) throw new BadRequestException('بنویسید چه چیزی هنوز درست نشده است');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.serviceRequest.updateMany({
        where: { id, status: r.status },
        data: { status: 'REVIEWING', doneAt: null, closedAt: null, rating: null, feedback: null, reopenCount: { increment: 1 }, dueAt: dueAt(now, r.priority) },
      });
      if (res.count !== 1) throw new ConflictException('این درخواست همین حالا تغییر کرد؛ صفحه را تازه کنید');
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'reopen', status: 'REVIEWING', note: reason.trim() } });
    });
    return this.get(buildingId, id, userId, roles);
  }

  /** What the repair cost, and the expense that paid it (the expense goes through the usual approvals). */
  async setCost(buildingId: string, id: string, input: { costRial: string; expenseId?: string }, userId: string, roles: Role[]) {
    if (!canManage(roles) && !roles.includes('ACCOUNTANT')) throw new ForbiddenException('ثبت هزینه با مدیر یا حسابدار است');
    const v = await this.viewer(buildingId, userId, roles);
    await this.mustSee(buildingId, id, v);
    const cost = parseRial(input.costRial);
    if (cost < 0n) throw new BadRequestException('مبلغ منفی نمی‌شود');
    if (input.expenseId) {
      const e = await this.prisma.expense.findFirst({ where: { id: input.expenseId, buildingId } });
      if (!e) throw new BadRequestException('این هزینه در این ساختمان نیست');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.serviceRequest.update({ where: { id }, data: { costRial: rialToString(cost), expenseId: input.expenseId ?? null } });
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'cost', note: rialToString(cost), internal: false } });
    });
    return this.get(buildingId, id, userId, roles);
  }

  async addPhoto(buildingId: string, id: string, input: { mime: string; dataBase64: string }, userId: string, roles: Role[]) {
    const v = await this.viewer(buildingId, userId, roles);
    const r = await this.mustSee(buildingId, id, v);
    if (!isStaff(roles) && !(await this.isParty(r, v))) throw new ForbiddenException('فقط ثبت‌کننده یا کارکنان عکس می‌گذارند');
    if (!(PHOTO_MIME as readonly string[]).includes(input.mime)) throw new BadRequestException('فقط عکس JPG، PNG یا WebP');
    const bytes = Buffer.from(input.dataBase64, 'base64');
    if (bytes.length === 0 || bytes.length > PHOTO_MAX_BYTES) throw new BadRequestException(`حجم عکس باید کمتر از ${Math.round(PHOTO_MAX_BYTES / 1024)} کیلوبایت باشد`);
    if (!looksLike(input.mime, bytes)) throw new BadRequestException('این فایل عکس نیست');
    return this.prisma.$transaction(async (tx) => {
      const count = await tx.requestPhoto.count({ where: { requestId: id } });
      if (count >= PHOTOS_PER_REQUEST) throw new ConflictException(`حداکثر ${PHOTOS_PER_REQUEST} عکس برای هر درخواست`);
      const p = await tx.requestPhoto.create({
        data: { requestId: id, mime: input.mime, bytes, sha256: createHash('sha256').update(bytes).digest('hex'), uploadedById: userId },
        select: { id: true, mime: true, createdAt: true },
      });
      await tx.requestEvent.create({ data: { requestId: id, actorId: userId, kind: 'photo' } });
      return p;
    });
  }

  /** People work can be assigned to: the building's staff and managers. */
  async assignees(buildingId: string) {
    const ms = await this.prisma.membership.findMany({
      where: { buildingId, role: { in: ['STAFF', 'TECHNICIAN', 'MANAGER'] } },
      select: { role: true, user: { select: { id: true, displayName: true, phone: true } } },
    });
    const seen = new Map<string, { id: string; displayName: string | null; phone: string; role: string }>();
    for (const m of ms) if (!seen.has(m.user.id) || m.role !== 'MANAGER') seen.set(m.user.id, { ...m.user, role: m.role });
    return [...seen.values()];
  }

  // ---------- planned care ----------

  async plans(buildingId: string) {
    await this.sweep(buildingId);
    const rows = await this.prisma.maintenancePlan.findMany({
      where: { buildingId },
      orderBy: [{ active: 'desc' }, { nextDueAt: 'asc' }],
      include: { requests: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, number: true, status: true, createdAt: true } } },
    });
    return rows.map(({ requests, ...p }) => ({ ...p, last: requests[0] ?? null }));
  }

  async createPlan(buildingId: string, input: PlanInput, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('برنامه‌ریزی با مدیر ساختمان است');
    if (!(CATEGORIES[input.kind] as readonly string[]).includes(input.category)) throw new BadRequestException('دسته معتبر نیست');
    if (!Number.isInteger(input.everyDays) || input.everyDays < 1 || input.everyDays > 366) throw new BadRequestException('فاصله بین ۱ تا ۳۶۶ روز است');
    const first = new Date(input.firstDueAt);
    if (Number.isNaN(first.getTime())) throw new BadRequestException('تاریخ نوبت اول معتبر نیست');
    if (input.assigneeId) {
      const m = await this.prisma.membership.findFirst({ where: { buildingId, userId: input.assigneeId, role: { in: ['STAFF', 'TECHNICIAN', 'MANAGER'] } } });
      if (!m) throw new BadRequestException('این شخص جزو کارکنان، تکنسین‌ها یا مدیران این ساختمان نیست');
    }
    const plan = await this.prisma.maintenancePlan.create({
      data: {
        buildingId,
        title: input.title.trim(),
        kind: input.kind,
        category: input.category,
        location: input.location?.trim() || null,
        everyDays: input.everyDays,
        nextDueAt: first,
        priority: input.priority ?? 'NORMAL',
        assigneeId: input.assigneeId ?? null,
        contractor: input.contractor?.trim() || null,
        createdById: userId,
      },
    });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'plan.create', targetType: 'MaintenancePlan', targetId: plan.id, payload: { everyDays: plan.everyDays } });
    await this.sweep(buildingId);
    return plan;
  }

  async setPlanActive(buildingId: string, planId: string, active: boolean, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('برنامه‌ریزی با مدیر ساختمان است');
    const p = await this.prisma.maintenancePlan.findFirst({ where: { id: planId, buildingId } });
    if (!p) throw new NotFoundException('برنامه پیدا نشد');
    return this.prisma.maintenancePlan.update({ where: { id: planId }, data: { active } });
  }

  /**
   * Housekeeping run on read (no scheduler needed on Vercel or Docker):
   * - a plan whose date has come opens one request and moves to its next date (missed turns are skipped, not piled up);
   * - a DONE request nobody confirmed for AUTO_CLOSE_DAYS closes by itself.
   * Serialized per building with an advisory lock, so two readers cannot open the same turn twice.
   */
  async sweep(buildingId: string, now = new Date()) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:requests:' + buildingId}, 0))::text AS locked`;
      const due = await tx.maintenancePlan.findMany({ where: { buildingId, active: true, nextDueAt: { lte: now } } });
      for (const p of due) {
        let next = p.nextDueAt.getTime();
        while (next <= now.getTime()) next += p.everyDays * DAY;
        const stillOpen = await tx.serviceRequest.findFirst({ where: { planId: p.id, status: { in: [...OPEN] } }, select: { id: true } });
        if (!stillOpen) {
          const number = await this.nextNumber(tx, buildingId);
          const r = await tx.serviceRequest.create({
            data: {
              buildingId,
              number,
              kind: p.kind,
              category: p.category,
              scope: 'COMMON',
              location: p.location ?? 'مشاعات',
              title: p.title,
              priority: p.priority,
              dueAt: dueAt(now, p.priority),
              requesterId: p.createdById,
              planId: p.id,
              status: p.assigneeId || p.contractor ? 'ASSIGNED' : 'RECEIVED',
              assigneeId: p.assigneeId,
              contractor: p.contractor,
              createdAt: now,
            },
          });
          await tx.requestEvent.create({ data: { requestId: r.id, kind: 'created', status: r.status, note: 'نوبت برنامه‌ی دوره‌ای' } });
        }
        await tx.maintenancePlan.update({ where: { id: p.id }, data: { nextDueAt: new Date(next) } });
      }
      const stale = await tx.serviceRequest.findMany({ where: { buildingId, status: 'DONE', doneAt: { lte: new Date(now.getTime() - AUTO_CLOSE_DAYS * DAY) } }, select: { id: true } });
      for (const s of stale) {
        const res = await tx.serviceRequest.updateMany({ where: { id: s.id, status: 'DONE' }, data: { status: 'CLOSED', closedAt: now } });
        if (res.count === 1) await tx.requestEvent.create({ data: { requestId: s.id, kind: 'auto-close', status: 'CLOSED', note: `${AUTO_CLOSE_DAYS} روز بی‌پاسخ` } });
      }
    });
  }

  // ---------- helpers ----------

  private async viewer(buildingId: string, userId: string, roles: Role[]): Promise<Viewer> {
    const ms = await this.prisma.membership.findMany({ where: { buildingId, userId, unitId: { not: null } }, select: { unitId: true } });
    return { userId, roles, unitIds: [...new Set(ms.map((m) => m.unitId!))] };
  }

  private visibleTo(v: Viewer): Prisma.ServiceRequestWhereInput[] {
    return [{ scope: 'COMMON' }, { requesterId: v.userId }, ...(v.unitIds.length ? [{ unitId: { in: v.unitIds } }] : [])];
  }

  private canSee(r: { scope: RequestScope; requesterId: string; unitId: string | null }, v: Viewer) {
    return isStaff(v.roles) || r.scope === 'COMMON' || r.requesterId === v.userId || (!!r.unitId && v.unitIds.includes(r.unitId));
  }

  /** Names of residents are for staff, the requester and the requester's own unit. */
  private namesVisible(r: { requesterId: string; unitId: string | null }, v: Viewer) {
    return isStaff(v.roles) || r.requesterId === v.userId || (!!r.unitId && v.unitIds.includes(r.unitId));
  }

  private async mustSee(buildingId: string, id: string, v: Viewer) {
    const r = await this.prisma.serviceRequest.findFirst({ where: { id, buildingId } });
    if (!r || !this.canSee(r, v)) throw new NotFoundException('درخواست پیدا نشد');
    return r;
  }

  private async isParty(r: { id: string; requesterId: string; unitId: string | null }, v: Viewer) {
    if (r.requesterId === v.userId || (r.unitId && v.unitIds.includes(r.unitId))) return true;
    return !!(await this.prisma.requestFollower.findUnique({ where: { requestId_userId: { requestId: r.id, userId: v.userId } } }));
  }

  /** The requester confirms. For a unit request anyone in that unit may; for staff-made reports, a manager may. */
  private async canConfirm(r: { requesterId: string; unitId: string | null; buildingId: string; planId: string | null }, v: Viewer) {
    if (r.requesterId === v.userId) return true;
    if (r.unitId && v.unitIds.includes(r.unitId)) return true;
    if (!canManage(v.roles)) return false;
    if (r.planId) return true;
    const requesterStaff = await this.prisma.membership.findFirst({ where: { buildingId: r.buildingId, userId: r.requesterId, role: { in: ['MANAGER', 'BOARD', 'STAFF', 'ACCOUNTANT', 'ADMIN', 'LOBBY', 'TECHNICIAN'] } } });
    return !!requesterStaff;
  }

  private abilities(r: Row, v: Viewer) {
    const open = isOpen(r.status);
    const manage = canManage(v.roles);
    const mine = r.requesterId === v.userId || (!!r.unitId && v.unitIds.includes(r.unitId));
    return {
      manage: manage && open,
      markDone: open && canMove(r.status, 'DONE', v.roles, r.assigneeId === v.userId),
      withdraw: r.requesterId === v.userId && r.status === 'RECEIVED',
      confirm: r.status === 'DONE' && (mine || (manage && !!r.planId)),
      reopen: (r.status === 'DONE' || r.status === 'CLOSED') && mine,
      follow: r.scope === 'COMMON' && open && r.requesterId !== v.userId,
      cost: manage || v.roles.includes('ACCOUNTANT'),
    };
  }

  private view(r: Row, v: Viewer, followed: boolean) {
    const named = this.namesVisible(r, v);
    return {
      id: r.id,
      number: r.number,
      kind: r.kind,
      category: r.category,
      scope: r.scope,
      unit: named ? r.unit : null,
      location: r.location,
      title: r.title,
      body: r.body,
      priority: r.priority,
      status: r.status,
      dueAt: r.dueAt,
      overdue: isOverdue(r),
      createdAt: r.createdAt,
      doneAt: r.doneAt,
      closedAt: r.closedAt,
      requester: named ? r.requester : null,
      mine: r.requesterId === v.userId,
      assignee: r.assignee,
      contractor: r.contractor,
      contractorPhone: isStaff(v.roles) ? r.contractorPhone : null,
      entryAllowed: r.entryAllowed,
      visitWindow: named ? r.visitWindow : null,
      costRial: r.costRial?.toString() ?? null,
      expenseId: r.expenseId,
      plan: r.plan,
      rating: r.rating,
      feedback: named ? r.feedback : null,
      reopenCount: r.reopenCount,
      followers: r._count.followers,
      photoCount: r._count.photos,
      followed,
    };
  }

  private async nextNumber(tx: Tx, buildingId: string) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:request-number:' + buildingId}, 0))::text AS locked`;
    const last = await tx.serviceRequest.findFirst({ where: { buildingId }, orderBy: { number: 'desc' }, select: { number: true } });
    return (last?.number ?? 1000) + 1;
  }

  /** Tell the requester and followers (not the person who made the change). Best effort. */
  private async tell(requestId: string, text: string, exceptUserId: string) {
    const r = await this.prisma.serviceRequest.findUnique({
      where: { id: requestId },
      select: { buildingId: true, title: true, requester: { select: { id: true, phone: true } }, followers: { select: { user: { select: { id: true, phone: true } } } } },
    });
    if (!r) return;
    const to = new Map<string, string>();
    for (const u of [r.requester, ...r.followers.map((f) => f.user)]) if (u.id !== exceptUserId) to.set(u.id, u.phone);
    await Promise.all([...to.values()].map((p) => this.sms.notify(p, text)));
    await this.inbox?.toUsers(r.buildingId, [...to.keys()], { kind: 'request', refType: 'request', refId: requestId, link: `/requests/${requestId}`, title: text, body: r.title });
  }
}

/** The first bytes must match the declared image type (no HTML or scripts behind an image name). */
export function looksLike(mime: string, b: Buffer): boolean {
  if (mime === 'image/jpeg') return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === 'image/png') return b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/webp') return b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP';
  return false;
}
