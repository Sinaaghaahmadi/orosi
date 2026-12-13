import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dayStart, EARLIEST, isHm, isYmd, jDay, LATEST, LOUD, MAX_DAYS, neighbours, OPEN_PER_UNIT, phase, SCOPE_FA, SCOPES, type Scope, spanDays, workingNow } from './policy.js';

const RESIDENT: Role[] = ['OWNER', 'TENANT', 'PROXY'];
/** the owner's side asks; a tenant asks the owner first */
const ASKERS: Role[] = ['OWNER', 'PROXY'];
const OFFICE: Role[] = ['MANAGER', 'BOARD', 'ADMIN'];
const DESK: Role[] = ['LOBBY', 'STAFF'];
const is = (roles: Role[], set: Role[]) => roles.some((r) => set.includes(r));

export type PermitInput = {
  unitId?: string;
  scope: string[];
  description: string;
  contractor?: string;
  contractorPhone?: string;
  crew?: number;
  startsOn: string;
  endsOn: string;
  hoursFrom?: string;
  hoursTo?: string;
};
export type Decision = { approve: boolean; conditions?: string; reason?: string; endsOn?: string; hoursFrom?: string; hoursTo?: string };

const include = { unit: { select: { id: true, number: true, block: true, floor: true } }, requestedBy: { select: { displayName: true } } } as const;
type Row = Awaited<ReturnType<PrismaService['renovationPermit']['findFirstOrThrow']>> & { unit: { id: string; number: string; block: string | null; floor: number }; requestedBy: { displayName: string | null } };

/** «مجوز بازسازی»: a unit asks, the office approves with conditions, the desk lets the crew in, neighbours are told. */
@Injectable()
export class RenovationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  // ---------- the unit ----------

  async mine(buildingId: string, userId: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, unitId: { not: null }, role: { in: RESIDENT } }, select: { unitId: true, role: true, unit: { select: { id: true, number: true } } } });
    const unitIds = [...new Set(ms.map((m) => m.unitId!))];
    const rows = await this.prisma.renovationPermit.findMany({ where: { unitId: { in: unitIds } }, include, orderBy: { createdAt: 'desc' }, take: 30 });
    const canAsk = ms.filter((m) => ASKERS.includes(m.role)).map((m) => m.unit!);
    return { permits: rows.map((r) => this.view(r as Row)), canAsk: [...new Map(canAsk.map((u) => [u.id, u])).values()], limits: { maxDays: MAX_DAYS, earliest: EARLIEST, latest: LATEST } };
  }

  async create(buildingId: string, input: PermitInput, userId: string) {
    const unitId = await this.askerUnit(buildingId, userId, input.unitId);
    const scope = [...new Set(input.scope)].filter((s): s is Scope => (SCOPES as readonly string[]).includes(s));
    if (!scope.length) throw new BadRequestException('نوع کار را انتخاب کنید');
    const description = input.description?.trim();
    if (!description || description.length < 10) throw new BadRequestException('کار را در یکی دو جمله شرح دهید');
    const { startsOn, endsOn } = this.span(input.startsOn, input.endsOn, true);
    const { hoursFrom, hoursTo } = this.hours(input.hoursFrom ?? '08:00', input.hoursTo ?? '17:00');
    const p = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:permit:' + buildingId}, 0))::text AS locked`;
      const open = await tx.renovationPermit.count({ where: { unitId, status: { in: ['REQUESTED', 'APPROVED'] } } });
      if (open >= OPEN_PER_UNIT) throw new ConflictException('این واحد درخواست باز دارد؛ اول آن را ببندید یا لغو کنید');
      const last = await tx.renovationPermit.findFirst({ where: { buildingId }, orderBy: { number: 'desc' }, select: { number: true } });
      const row = await tx.renovationPermit.create({
        data: {
          buildingId, unitId, number: (last?.number ?? 0) + 1, scope, description: description.slice(0, 1000),
          contractor: input.contractor?.trim() || null, contractorPhone: input.contractorPhone?.trim() || null, crew: input.crew ?? null,
          startsOn, endsOn, hoursFrom, hoursTo, requestedById: userId,
        },
        include,
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'renovation.request', targetType: 'RenovationPermit', targetId: row.id, payload: { unitId, scope, startsOn: input.startsOn, endsOn: input.endsOn } });
      return row as Row;
    });
    await this.inbox.toRoles(buildingId, { in: ['MANAGER', 'BOARD'] }, {
      kind: 'renovation', refType: 'permit', refId: p.id, link: `/renovation/${p.id}`,
      title: `درخواست مجوز بازسازی واحد ${faDigits(p.unit.number)}`,
      body: `${this.scopeText(p.scope)} · ${jDay(p.startsOn)} تا ${jDay(p.endsOn)}`,
    }, undefined, userId);
    return this.view(p);
  }

  async cancel(buildingId: string, id: string, userId: string, roles: Role[]) {
    const p = await this.load(buildingId, id);
    const office = is(roles, OFFICE);
    if (!office) await this.askerUnit(buildingId, userId, p.unitId);
    const r = await this.prisma.renovationPermit.updateMany({ where: { id, status: { in: ['REQUESTED', 'APPROVED'] } }, data: { status: 'CANCELED', doneAt: new Date() } });
    if (r.count !== 1) throw new ConflictException('این مجوز دیگر باز نیست');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'renovation.cancel', targetType: 'RenovationPermit', targetId: id, payload: { was: p.status } });
    if (p.status === 'APPROVED') {
      await this.inbox.toRoles(buildingId, { in: ['LOBBY', 'STAFF', 'MANAGER'] }, { kind: 'renovation', refType: 'permit', refId: id, link: `/renovation/${id}`, title: `مجوز بازسازی واحد ${faDigits(p.unit.number)} لغو شد`, body: 'از این پس اکیپ این واحد را راه ندهید.' }, undefined, userId);
    }
    return { ok: true };
  }

  /** The work is finished: the unit or the office closes the permit, and the desk stops letting the crew in. */
  async done(buildingId: string, id: string, userId: string, roles: Role[]) {
    const p = await this.load(buildingId, id);
    const office = is(roles, OFFICE);
    if (!office) await this.askerUnit(buildingId, userId, p.unitId);
    const r = await this.prisma.renovationPermit.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'DONE', doneAt: new Date() } });
    if (r.count !== 1) throw new ConflictException('فقط مجوز تأییدشده بسته می‌شود');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'renovation.done', targetType: 'RenovationPermit', targetId: id, payload: {} });
    await this.inbox.toRoles(buildingId, { in: office ? ['LOBBY', 'STAFF'] : ['LOBBY', 'STAFF', 'MANAGER'] }, { kind: 'renovation', refType: 'permit', refId: id, link: `/renovation/${id}`, title: `بازسازی واحد ${faDigits(p.unit.number)} تمام شد`, body: 'مجوز بسته شد.' }, undefined, userId);
    return { ok: true };
  }

  // ---------- the office and the desk ----------

  /** The office sees every permit; the desk sees approved ones, today's crews first. */
  async list(buildingId: string, roles: Role[]) {
    if (is(roles, OFFICE)) {
      const rows = await this.prisma.renovationPermit.findMany({ where: { buildingId, OR: [{ status: { in: ['REQUESTED', 'APPROVED'] } }, { createdAt: { gt: new Date(Date.now() - 120 * 86_400_000) } }] }, include, orderBy: { createdAt: 'desc' }, take: 200 });
      return rows.map((r) => this.view(r as Row));
    }
    if (!is(roles, DESK)) throw new ForbiddenException();
    const rows = await this.prisma.renovationPermit.findMany({ where: { buildingId, status: 'APPROVED' }, include, orderBy: { startsOn: 'asc' } });
    const order = { ACTIVE: 0, OVERDUE: 1, UPCOMING: 2 } as Record<string, number>;
    return rows.map((r) => this.view(r as Row)).sort((a, b) => (order[a.phase] ?? 3) - (order[b.phase] ?? 3));
  }

  async get(buildingId: string, id: string, userId: string, roles: Role[]) {
    const p = await this.load(buildingId, id);
    if (!is(roles, OFFICE)) {
      const mine = await this.prisma.membership.count({ where: { userId, buildingId, unitId: p.unitId, role: { in: RESIDENT } } });
      if (!mine && !(is(roles, DESK) && p.status === 'APPROVED')) throw new ForbiddenException();
    }
    return this.view(p);
  }

  async decide(buildingId: string, id: string, d: Decision, userId: string, roles: Role[]) {
    if (!is(roles, OFFICE)) throw new ForbiddenException('مجوز را مدیر یا هیئت‌مدیره می‌دهد');
    const p = await this.load(buildingId, id);
    if (p.status !== 'REQUESTED') throw new ConflictException('دربارهٔ این درخواست قبلاً تصمیم گرفته شده است');
    const conditions = d.conditions?.trim().slice(0, 1000) || null;
    const reason = d.reason?.trim().slice(0, 500) || null;
    if (!d.approve && (reason?.length ?? 0) < 5) throw new BadRequestException('دلیل رد را بنویسید تا واحد بداند چه کند');
    const data: Record<string, unknown> = { status: d.approve ? 'APPROVED' : 'REJECTED', conditions, reason: d.approve ? null : reason, decidedById: userId, decidedAt: new Date() };
    if (d.approve && d.endsOn) data.endsOn = this.span(p.startsOn.toISOString(), d.endsOn, false).endsOn;
    if (d.approve && (d.hoursFrom || d.hoursTo)) Object.assign(data, this.hours(d.hoursFrom ?? p.hoursFrom, d.hoursTo ?? p.hoursTo));
    const r = await this.prisma.renovationPermit.updateMany({ where: { id, status: 'REQUESTED' }, data });
    if (r.count !== 1) throw new ConflictException('دربارهٔ این درخواست قبلاً تصمیم گرفته شده است');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: d.approve ? 'renovation.approve' : 'renovation.reject', targetType: 'RenovationPermit', targetId: id, payload: { conditions, reason, endsOn: d.endsOn ?? null } });
    const q = await this.load(buildingId, id);
    const askers = await this.prisma.membership.findMany({ where: { buildingId, unitId: q.unitId, role: { in: ASKERS } }, select: { userId: true } });
    const unitPeople = [...new Set([q.requestedById, ...askers.map((a) => a.userId)])];
    const when = `${jDay(q.startsOn)} تا ${jDay(q.endsOn)}، ساعت ${faDigits(q.hoursFrom)} تا ${faDigits(q.hoursTo)}`;
    if (!d.approve) {
      await this.inbox.toUsers(buildingId, unitPeople, { kind: 'renovation', refType: 'permit', refId: id, link: `/renovation/${id}`, title: 'درخواست مجوز بازسازی رد شد', body: reason, sms: `اُرُسی: درخواست مجوز بازسازی واحد ${faDigits(q.unit.number)} رد شد. ${reason}` });
      return this.view(q);
    }
    await this.inbox.toUsers(buildingId, unitPeople, { kind: 'renovation', refType: 'permit', refId: id, link: `/renovation/${id}`, title: 'مجوز بازسازی تأیید شد', body: `${when}${conditions ? ` · شرط‌ها: ${conditions}` : ''}`, sms: `اُرُسی: مجوز بازسازی واحد ${faDigits(q.unit.number)} تأیید شد (${when}).` });
    await this.inbox.toRoles(buildingId, { in: ['LOBBY', 'STAFF'] }, { kind: 'renovation', refType: 'permit', refId: id, link: `/renovation/${id}`, title: `بازسازی واحد ${faDigits(q.unit.number)}`, body: `${when}${q.contractor ? ` · پیمانکار: ${q.contractor}` : ''}${q.crew ? ` · ${faDigits(q.crew)} نفر` : ''}` }, undefined, userId);
    if (q.scope.some((s) => LOUD.includes(s as Scope))) {
      const all = await this.prisma.unit.findMany({ where: { buildingId }, select: { id: true, floor: true, block: true } });
      const near = neighbours(all, q.unit).map((u) => u.id);
      if (near.length) {
        await this.inbox.toUnits(buildingId, near, { kind: 'renovation', refType: 'permit', refId: id, link: '/inbox', title: `کار ساختمانی در واحد ${faDigits(q.unit.number)}`, body: `${this.scopeText(q.scope)} · ${when}. جمعه‌ها کار نمی‌کنند.` });
      }
    }
    return this.view(q);
  }

  // ---------- helpers ----------

  private view(p: Row, now = new Date()) {
    return {
      id: p.id, number: p.number, unit: p.unit, scope: p.scope, scopeFa: p.scope.map((s) => SCOPE_FA[s as Scope] ?? s),
      description: p.description, contractor: p.contractor, contractorPhone: p.contractorPhone, crew: p.crew,
      startsOn: p.startsOn, endsOn: p.endsOn, days: spanDays(p.startsOn, p.endsOn), hoursFrom: p.hoursFrom, hoursTo: p.hoursTo,
      status: p.status, phase: phase(p, now), workingNow: workingNow(p, now), conditions: p.conditions, reason: p.reason,
      requestedBy: p.requestedBy.displayName, decidedAt: p.decidedAt, doneAt: p.doneAt, createdAt: p.createdAt,
    };
  }

  private scopeText(scope: string[]) {
    return scope.map((s) => SCOPE_FA[s as Scope] ?? s).join('، ');
  }

  private span(from: string, to: string, fresh: boolean) {
    const fromYmd = from.length > 10 ? new Date(new Date(from).getTime() + 210 * 60_000).toISOString().slice(0, 10) : from;
    if (!isYmd(fromYmd) || !isYmd(to)) throw new BadRequestException('تاریخ شروع و پایان را انتخاب کنید');
    const startsOn = dayStart(fromYmd);
    const endsOn = dayStart(to);
    if (fresh && startsOn.getTime() < dayStart(new Date(Date.now() + 210 * 60_000).toISOString().slice(0, 10)).getTime()) throw new BadRequestException('شروع کار از امروز به بعد است');
    const days = spanDays(startsOn, endsOn);
    if (days < 1) throw new BadRequestException('پایان کار بعد از شروع آن است');
    if (days > MAX_DAYS) throw new BadRequestException(`هر مجوز حداکثر ${faDigits(MAX_DAYS)} روز است؛ برای بیشتر، بعداً مجوز تازه بگیرید`);
    return { startsOn, endsOn };
  }

  private hours(hoursFrom: string, hoursTo: string) {
    if (!isHm(hoursFrom) || !isHm(hoursTo) || hoursFrom >= hoursTo) throw new BadRequestException('ساعت شروع و پایان کار روزانه را درست بنویسید');
    if (hoursFrom < EARLIEST || hoursTo > LATEST) throw new BadRequestException(`کار ساختمانی بین ساعت ${faDigits(EARLIEST)} تا ${faDigits(LATEST)} است`);
    return { hoursFrom, hoursTo };
  }

  private async load(buildingId: string, id: string) {
    const p = await this.prisma.renovationPermit.findFirst({ where: { id, buildingId }, include });
    if (!p) throw new NotFoundException();
    return p as Row;
  }

  private async askerUnit(buildingId: string, userId: string, unitId?: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, unitId: { not: null }, role: { in: RESIDENT } }, select: { unitId: true, role: true } });
    const askable = [...new Set(ms.filter((m) => ASKERS.includes(m.role)).map((m) => m.unitId!))];
    if (!askable.length) throw new ForbiddenException(ms.length ? 'درخواست بازسازی را مالک واحد یا وکیل او ثبت می‌کند' : 'این کار برای ساکنان واحدهاست');
    if (unitId) {
      if (!askable.includes(unitId)) throw new ForbiddenException('درخواست بازسازی را مالک واحد یا وکیل او ثبت می‌کند');
      return unitId;
    }
    if (askable.length > 1) throw new BadRequestException('واحد را انتخاب کنید');
    return askable[0];
  }
}
