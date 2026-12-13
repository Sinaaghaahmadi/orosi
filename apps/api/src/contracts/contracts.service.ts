import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import { parseRial, rialToString } from '../common/money.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { ContractKind, Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { looksLike } from '../requests/requests.service.js';
import { CATEGORIES, CYCLES, contractStatus, DAY, daysLeft, KIND_FA, urgentWhenLapsed } from './policy.js';

const MANAGE: Role[] = ['MANAGER', 'ADMIN'];
const OFFICE: Role[] = ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'];
const CREW: Role[] = ['STAFF', 'LOBBY', 'TECHNICIAN'];
/** who hears that a contract is ending or has run out */
const TOLD: Role[] = ['MANAGER', 'BOARD'];
const DOC_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
const DOC_MAX_BYTES = 700 * 1024;

export interface ContractInput {
  kind?: ContractKind;
  category?: string;
  title?: string;
  vendor?: string | null;
  vendorPhone?: string | null;
  startsOn?: string | null;
  endsOn?: string;
  amountRial?: string | null;
  cycle?: string | null;
  noticeDays?: number;
  note?: string | null;
  doc?: { mime: string; dataBase64: string } | null;
}
type Row = Prisma.ContractGetPayload<{ omit: { doc: true }; include: { renewedBy: { select: { id: true; number: true } }; renews: { select: { id: true; number: true } } } }>;
const INCLUDE = { renewedBy: { select: { id: true, number: true } }, renews: { select: { id: true, number: true } } } as const;

/**
 * «قراردادها»: maintenance contracts, insurance policies and permits that run out. Nobody has to remember the
 * end date: the office is told when one enters its notice window and again if it runs out unrenewed.
 */
@Injectable()
export class ContractsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  async list(buildingId: string, roles: Role[]) {
    await this.sweep(buildingId);
    const rows = await this.prisma.contract.findMany({ where: { buildingId }, omit: { doc: true }, include: INCLUDE, orderBy: { endsOn: 'asc' } });
    return rows.map((c) => this.view(c, roles));
  }

  /** For the office's home: how many need attention. */
  async summary(buildingId: string, roles: Role[]) {
    if (!roles.some((r) => OFFICE.includes(r))) throw new ForbiddenException();
    const all = await this.list(buildingId, roles);
    const count = (s: string) => all.filter((c) => c.status === s).length;
    const next = all.find((c) => c.status === 'LAPSED') ?? all.find((c) => c.status === 'ENDING') ?? null;
    return { active: count('ACTIVE'), ending: count('ENDING'), lapsed: count('LAPSED'), next: next ? { id: next.id, title: next.title, daysLeft: next.daysLeft, status: next.status } : null };
  }

  async get(buildingId: string, id: string, roles: Role[]) {
    await this.sweep(buildingId);
    const c = await this.prisma.contract.findFirst({ where: { id, buildingId }, omit: { doc: true }, include: INCLUDE });
    if (!c) throw new NotFoundException();
    return this.view(c, roles);
  }

  async doc(buildingId: string, id: string, roles: Role[]) {
    if (!roles.some((r) => OFFICE.includes(r))) throw new ForbiddenException('سند قرارداد را دفتر ساختمان می‌بیند');
    const c = await this.prisma.contract.findFirst({ where: { id, buildingId }, select: { doc: true, docMime: true } });
    if (!c?.doc || !c.docMime) throw new NotFoundException();
    return { mime: c.docMime, bytes: Buffer.from(c.doc) };
  }

  async create(buildingId: string, input: ContractInput, userId: string, roles: Role[], renewsId?: string) {
    this.mustManage(roles);
    const data = this.clean(input, true);
    const c = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:contract-number:' + buildingId}, 0))::text AS locked`;
      const last = await tx.contract.findFirst({ where: { buildingId }, orderBy: { number: 'desc' }, select: { number: true } });
      const row = await tx.contract.create({
        data: { ...(data as Prisma.ContractUncheckedCreateInput), buildingId, number: (last?.number ?? 0) + 1, createdById: userId, renewsId: renewsId ?? null },
        omit: { doc: true },
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: renewsId ? 'contract.renew' : 'contract.create', targetType: 'Contract', targetId: row.id, payload: { number: row.number, kind: row.kind, endsOn: row.endsOn.toISOString(), renews: renewsId ?? null } });
      return row;
    });
    return this.get(buildingId, c.id, roles);
  }

  async update(buildingId: string, id: string, input: ContractInput, userId: string, roles: Role[]) {
    this.mustManage(roles);
    const before = await this.prisma.contract.findFirst({ where: { id, buildingId }, omit: { doc: true } });
    if (!before) throw new NotFoundException();
    if (before.endedAt) throw new ConflictException('این قرارداد پایان یافته است');
    const data = this.clean(input, false);
    // a new end date starts the reminders over
    if (data.endsOn && (data.endsOn as Date).getTime() !== before.endsOn.getTime()) Object.assign(data, { warnedAt: null, lapsedAt: null });
    if ((data.startsOn ?? before.startsOn) && (data.endsOn ?? before.endsOn) <= (data.startsOn ?? before.startsOn)!) throw new BadRequestException('پایان باید بعد از شروع باشد');
    await this.prisma.$transaction(async (tx) => {
      await tx.contract.update({ where: { id }, data: data as Prisma.ContractUncheckedUpdateInput, select: { id: true } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'contract.update', targetType: 'Contract', targetId: id, payload: { fields: Object.keys(data).filter((k) => !['doc', 'warnedAt', 'lapsedAt'].includes(k)) } });
    });
    return this.get(buildingId, id, roles);
  }

  /** A renewal is a new contract that points back at the old one; the old one stops reminding. */
  async renew(buildingId: string, id: string, input: ContractInput, userId: string, roles: Role[]) {
    this.mustManage(roles);
    const old = await this.prisma.contract.findFirst({ where: { id, buildingId }, omit: { doc: true }, include: { renewedBy: { select: { id: true } } } });
    if (!old) throw new NotFoundException();
    if (old.endedAt) throw new ConflictException('قرارداد پایان‌یافته تمدید نمی‌شود؛ قرارداد تازه ثبت کنید');
    if (old.renewedBy) throw new ConflictException('این قرارداد قبلاً تمدید شده است');
    if (!input.endsOn) throw new BadRequestException('پایان دورهٔ تازه را بنویسید');
    const merged: ContractInput = {
      kind: old.kind, category: old.category, title: old.title, vendor: old.vendor, vendorPhone: old.vendorPhone, cycle: old.cycle, noticeDays: old.noticeDays, note: old.note,
      amountRial: old.amountRial?.toString() ?? null,
      startsOn: new Date(Math.max(old.endsOn.getTime() + DAY, Date.now() - 365 * DAY)).toISOString(),
      ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)),
    };
    if (new Date(merged.endsOn!).getTime() <= old.endsOn.getTime()) throw new BadRequestException('پایان دورهٔ تازه باید بعد از پایان دورهٔ فعلی باشد');
    try {
      return await this.create(buildingId, merged, userId, roles, old.id);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('این قرارداد قبلاً تمدید شده است');
      throw e;
    }
  }

  async end(buildingId: string, id: string, reason: string, userId: string, roles: Role[]) {
    this.mustManage(roles);
    const why = reason.trim();
    if (why.length < 3) throw new BadRequestException('دلیل پایان را بنویسید');
    const r = await this.prisma.contract.updateMany({ where: { id, buildingId, endedAt: null }, data: { endedAt: new Date(), endedReason: why } });
    if (r.count !== 1) throw new ConflictException('این قرارداد پیدا نشد یا قبلاً پایان یافته است');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'contract.end', targetType: 'Contract', targetId: id, payload: { reason: why } });
    return this.get(buildingId, id, roles);
  }

  /**
   * Run on read: a contract entering its notice window tells the manager and the board once; one that runs out
   * unrenewed tells them again (urgent, with a text, for a permit or a policy). Each step is claimed with a
   * conditional update, so two readers never send it twice.
   */
  async sweep(buildingId: string, now = new Date()) {
    const open = await this.prisma.contract.findMany({
      where: { buildingId, endedAt: null, renewedBy: { is: null }, OR: [{ warnedAt: null }, { lapsedAt: null }], endsOn: { lte: new Date(now.getTime() + 181 * DAY) } },
      select: { id: true, number: true, kind: true, title: true, vendor: true, endsOn: true, noticeDays: true, warnedAt: true, lapsedAt: true },
    });
    for (const c of open) {
      const left = daysLeft(c.endsOn, now);
      const what = `${KIND_FA[c.kind]} «${c.title}»`;
      if (left < 0 && !c.lapsedAt) {
        const won = await this.prisma.contract.updateMany({ where: { id: c.id, lapsedAt: null }, data: { lapsedAt: now, warnedAt: c.warnedAt ?? now } });
        if (won.count !== 1) continue;
        const urgent = urgentWhenLapsed(c.kind);
        await this.inbox.toRoles(buildingId, { in: TOLD }, {
          kind: 'contract', refType: 'contract', refId: c.id, link: `/console/contracts/${c.id}`, urgent,
          title: `${what} تمام شده و تمدید نشده است`,
          body: `${faDigits(-left)} روز از پایانش گذشته${c.vendor ? ` · ${c.vendor}` : ''}`,
          ...(urgent ? { sms: `اُرُسی: ${what} تمام شده و تمدید نشده است.` } : {}),
        });
      } else if (left >= 0 && left <= c.noticeDays && !c.warnedAt) {
        const won = await this.prisma.contract.updateMany({ where: { id: c.id, warnedAt: null }, data: { warnedAt: now } });
        if (won.count !== 1) continue;
        await this.inbox.toRoles(buildingId, { in: TOLD }, {
          kind: 'contract', refType: 'contract', refId: c.id, link: `/console/contracts/${c.id}`,
          title: left === 0 ? `${what} امروز تمام می‌شود` : `${what} ${faDigits(left)} روز دیگر تمام می‌شود`,
          body: `برای تمدید یا عوض کردن پیمانکار وقت هست${c.vendor ? ` · ${c.vendor}` : ''}`,
        });
      }
    }
  }

  // ---------- helpers ----------

  private mustManage(roles: Role[]) {
    if (!roles.some((r) => MANAGE.includes(r))) throw new ForbiddenException('قراردادها را مدیر ساختمان ثبت می‌کند');
  }

  /** Validate an input; `full` requires what a new contract must have. Returns Prisma data. */
  private clean(i: ContractInput, full: boolean): Record<string, unknown> {
    const d: Record<string, unknown> = {};
    if (full || i.kind !== undefined) {
      if (!i.kind || !['SERVICE', 'INSURANCE', 'LICENSE'].includes(i.kind)) throw new BadRequestException('نوع را انتخاب کنید');
      d.kind = i.kind;
    }
    if (full || i.category !== undefined) {
      if (!i.category || !(CATEGORIES as readonly string[]).includes(i.category)) throw new BadRequestException('موضوع را انتخاب کنید');
      d.category = i.category;
    }
    if (full || i.title !== undefined) {
      const t = i.title?.trim() ?? '';
      if (t.length < 3 || t.length > 120) throw new BadRequestException('عنوان را بنویسید');
      d.title = t;
    }
    if (i.vendor !== undefined) d.vendor = i.vendor?.trim() || null;
    if (i.vendorPhone !== undefined) {
      const p = i.vendorPhone?.replace(/[\s-]/g, '') || null;
      if (p && !/^\+?\d{4,15}$/.test(p)) throw new BadRequestException('شمارهٔ تلفن پیمانکار درست نیست');
      d.vendorPhone = p;
    }
    if (i.note !== undefined) d.note = i.note?.trim() || null;
    if (full || i.endsOn !== undefined) {
      const e = new Date(i.endsOn ?? '');
      if (Number.isNaN(e.getTime()) || e.getTime() < Date.now() - 365 * DAY || e.getTime() > Date.now() + 10 * 365 * DAY) throw new BadRequestException('تاریخ پایان درست نیست');
      d.endsOn = e;
    }
    if (i.startsOn !== undefined) {
      const s = i.startsOn ? new Date(i.startsOn) : null;
      if (s && Number.isNaN(s.getTime())) throw new BadRequestException('تاریخ شروع درست نیست');
      d.startsOn = s;
    }
    if (d.startsOn && d.endsOn && (d.endsOn as Date) <= (d.startsOn as Date)) throw new BadRequestException('پایان باید بعد از شروع باشد');
    if (i.amountRial !== undefined) {
      if (i.amountRial === null || i.amountRial === '') d.amountRial = null;
      else {
        const a = parseRial(i.amountRial);
        if (a <= 0n) throw new BadRequestException('مبلغ باید بزرگ‌تر از صفر باشد');
        d.amountRial = rialToString(a);
      }
    }
    if (i.cycle !== undefined) {
      if (i.cycle && !(CYCLES as readonly string[]).includes(i.cycle)) throw new BadRequestException('دورهٔ پرداخت درست نیست');
      d.cycle = i.cycle || null;
    }
    if (i.noticeDays !== undefined) {
      if (!Number.isInteger(i.noticeDays) || i.noticeDays < 1 || i.noticeDays > 180) throw new BadRequestException('یادآوری بین ۱ تا ۱۸۰ روز پیش از پایان است');
      d.noticeDays = i.noticeDays;
    }
    if (i.doc !== undefined) {
      if (i.doc === null) Object.assign(d, { doc: null, docMime: null, docSha256: null });
      else {
        if (!(DOC_MIME as readonly string[]).includes(i.doc.mime)) throw new BadRequestException('سند باید عکس یا PDF باشد');
        const bytes = Buffer.from(i.doc.dataBase64, 'base64');
        const ok = i.doc.mime === 'application/pdf' ? bytes.subarray(0, 5).toString('ascii') === '%PDF-' : looksLike(i.doc.mime, bytes);
        if (!bytes.length || bytes.length > DOC_MAX_BYTES || !ok) throw new BadRequestException('فایل سند درست نیست یا از ۷۰۰ کیلوبایت بزرگ‌تر است');
        Object.assign(d, { doc: new Uint8Array(bytes), docMime: i.doc.mime, docSha256: createHash('sha256').update(bytes).digest('hex') });
      }
    }
    return d;
  }

  /** Residents see what covers the building and until when; the crew also the vendor's phone; the office everything. */
  private view(c: Row, roles: Role[]) {
    const office = roles.some((r) => OFFICE.includes(r));
    const crew = office || roles.some((r) => CREW.includes(r));
    const status = contractStatus({ endsOn: c.endsOn, noticeDays: c.noticeDays, endedAt: c.endedAt, renewed: !!c.renewedBy });
    return {
      id: c.id, number: c.number, kind: c.kind, category: c.category, title: c.title, vendor: c.vendor,
      startsOn: c.startsOn, endsOn: c.endsOn, daysLeft: daysLeft(c.endsOn), status,
      renews: c.renews, renewedBy: c.renewedBy,
      vendorPhone: crew ? c.vendorPhone : null,
      ...(office
        ? { amountRial: c.amountRial?.toString() ?? null, cycle: c.cycle, noticeDays: c.noticeDays, note: c.note, hasDoc: !!c.docMime, docMime: c.docMime, endedAt: c.endedAt, endedReason: c.endedReason, warnedAt: c.warnedAt, lapsedAt: c.lapsedAt, createdAt: c.createdAt }
        : {}),
    };
  }
}
