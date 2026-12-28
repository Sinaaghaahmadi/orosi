import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Role, VisitStatus } from '../generated/prisma/enums.js';
import { inQuiet, InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const H = 3600_000;
const OFF = 210 * 60_000;
/** Roles that run the front desk. In a small building the caretaker (STAFF) is the lobby. */
export const DESK_ROLES: Role[] = ['LOBBY', 'STAFF', 'MANAGER', 'BOARD', 'ADMIN'];
/** Roles that may send a notice to units or blocks. */
export const NOTICE_ROLES: Role[] = ['LOBBY', 'MANAGER', 'BOARD', 'ADMIN'];
const RESIDENT: Role[] = ['OWNER', 'TENANT', 'PROXY'];
/** a package waiting this long gets one reminder; perishables much sooner */
export const REMIND_AFTER_H = 48;
export const REMIND_PERISHABLE_H = 3;
const KIND_FA: Record<string, string> = { GUEST: 'مهمان', DELIVERY: 'پیک', SERVICE: 'خدمات', OTHER: 'مراجعه‌کننده' };

export const atDesk = (roles: Role[]) => roles.some((r) => DESK_ROLES.includes(r));
const tehranDate = (t = new Date()) => new Date(t.getTime() + OFF).toISOString().slice(0, 10);
const weekday = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 1) % 7;
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export type Audience = { all: true } | { blocks: string[] } | { units: string[] };

/** «لابی‌من»: the front desk. Packages, visitors, standing guests, unit instructions, the shift log and notices. */
@Injectable()
export class LobbyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  // ---------- the desk ----------

  async desk(buildingId: string, roles: Role[]) {
    this.mustDesk(roles);
    await this.sweep(buildingId);
    const today = tehranDate();
    const dayStart = new Date(new Date(`${today}T00:00:00Z`).getTime() - OFF);
    const [packages, visits, passes, log, units, notes, notices] = await Promise.all([
      this.prisma.package.findMany({ where: { buildingId, status: 'WAITING' }, include: { unit: { select: { id: true, number: true, block: true } } }, orderBy: [{ perishable: 'desc' }, { createdAt: 'asc' }] }),
      this.prisma.visit.findMany({
        where: { buildingId, OR: [{ status: 'ASKING' }, { status: 'EXPECTED', expectedOn: today }, { status: 'ADMITTED', arrivedAt: { gte: dayStart } }, { status: { in: ['TURNED_AWAY', 'LEFT'] }, createdAt: { gte: dayStart } }] },
        include: { unit: { select: { id: true, number: true, block: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.passesOn(buildingId, today),
      this.prisma.shiftNote.findMany({ where: { buildingId }, include: { author: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.unit.findMany({ where: { buildingId }, select: { id: true, number: true, block: true }, orderBy: { number: 'asc' } }),
      this.prisma.deskNote.findMany({ where: { unit: { buildingId } } }),
      this.notices(buildingId, 5),
    ]);
    const noteOf = (unitId: string) => {
      const n = notes.find((x) => x.unitId === unitId);
      return n ? { text: n.text, quietFrom: n.quietFrom, quietTo: n.quietTo, quietNow: inQuiet(n.quietFrom, n.quietTo), holdPackages: n.holdPackages } : null;
    };
    const now = Date.now();
    return {
      date: today,
      stats: {
        packages: packages.length,
        perishable: packages.filter((p) => p.perishable).length,
        stale: packages.filter((p) => now - p.createdAt.getTime() > REMIND_AFTER_H * H).length,
        asking: visits.filter((v) => v.status === 'ASKING').length,
        expected: visits.filter((v) => v.status === 'EXPECTED').length + passes.length,
        inside: visits.filter((v) => v.status === 'ADMITTED').length,
      },
      // the desk never sees the code: the resident says it at pickup, which is what proves it is them
      packages: packages.map((p) => ({ ...this.pkgView(p, false), deskNote: noteOf(p.unitId) })),
      visits: visits.map((v) => ({ ...this.visitView(v), deskNote: noteOf(v.unitId) })),
      passes: passes.map((p) => ({ id: p.id, name: p.name, note: p.note, from: p.from, to: p.to, unit: p.unit })),
      log: log.map((l) => ({ id: l.id, kind: l.kind, text: l.text, at: l.createdAt, by: l.author.displayName })),
      units: units.map((u) => ({ ...u, deskNote: noteOf(u.id) })),
      blocks: [...new Set(units.map((u) => u.block).filter((b): b is string => !!b))].sort(),
      notices,
    };
  }

  // ---------- packages ----------

  async logPackage(buildingId: string, input: { unitId: string; carrier?: string; description?: string; shelf?: string; perishable?: boolean }, userId: string, roles: Role[]) {
    this.mustDesk(roles);
    const unit = await this.unit(buildingId, input.unitId);
    const p = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:package-number:' + buildingId}, 0))::text AS locked`;
      const last = await tx.package.findFirst({ where: { buildingId }, orderBy: { number: 'desc' }, select: { number: true } });
      const p = await tx.package.create({
        data: {
          buildingId, unitId: unit.id, number: (last?.number ?? 100) + 1, carrier: input.carrier?.trim() || null, description: input.description?.trim() || null,
          shelf: input.shelf?.trim() || null, perishable: !!input.perishable, code: String(randomInt(1000, 10000)), receivedById: userId,
        },
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'package.log', targetType: 'Package', targetId: p.id, payload: { unit: unit.number, perishable: p.perishable } });
      return p;
    });
    const what = [p.carrier, p.description].filter(Boolean).join(' · ');
    await this.inbox.toUnits(buildingId, [unit.id], {
      kind: 'package', urgent: p.perishable, refType: 'package', refId: p.id, link: '/concierge',
      title: p.perishable ? 'مرسولهٔ فاسدشدنی برایتان رسید' : 'مرسولهٔ شما در لابی است',
      body: `${what ? what + ' · ' : ''}کد تحویل: ${faDigits(p.code)}${p.shelf ? ` · قفسهٔ ${p.shelf}` : ''}`,
      sms: `اُرُسی: مرسوله‌ای برای واحد ${faDigits(unit.number)} در لابی است${p.perishable ? ' (فاسدشدنی)' : ''}. کد تحویل: ${faDigits(p.code)}`,
    });
    return this.pkgView({ ...p, unit }, false);
  }

  /** Hand a package over. The code is the proof; without it the desk writes why (e.g. "known neighbour, called the unit"). */
  async pickup(buildingId: string, id: string, input: { code?: string; by: string; override?: string }, userId: string, roles: Role[]) {
    this.mustDesk(roles);
    const p = await this.prisma.package.findFirst({ where: { id, buildingId }, include: { unit: { select: { id: true, number: true, block: true } } } });
    if (!p) throw new NotFoundException('مرسوله پیدا نشد');
    if (p.status !== 'WAITING') throw new ConflictException('این مرسوله قبلاً تحویل یا برگشت داده شده');
    const code = (input.code ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
    const override = input.override?.trim();
    if (code !== p.code && (override?.length ?? 0) < 5) throw new BadRequestException(code ? 'کد تحویل درست نیست' : 'کد تحویل را بپرسید، یا بنویسید چرا بدون کد تحویل می‌دهید');
    const by = input.by.trim();
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.package.updateMany({ where: { id, status: 'WAITING' }, data: { status: 'PICKED_UP', pickedUpAt: new Date(), pickedUpBy: by, handedById: userId, override: code === p.code ? null : override } });
      if (!n.count) throw new ConflictException('این مرسوله همین حالا تحویل شد');
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'package.pickup', targetType: 'Package', targetId: id, payload: { by, withCode: code === p.code } });
    });
    // A receipt to the unit: if someone else took it, they know at once.
    await this.inbox.toUnits(buildingId, [p.unitId], { kind: 'package', refType: 'package', refId: id, link: '/concierge', title: 'مرسوله تحویل شد', body: `تحویل به ${by}${code === p.code ? ' با کد' : ` بدون کد: ${override}`}` });
    return { ok: true };
  }

  async returnPackage(buildingId: string, id: string, reason: string, userId: string, roles: Role[]) {
    this.mustDesk(roles);
    const p = await this.prisma.package.findFirst({ where: { id, buildingId } });
    if (!p) throw new NotFoundException('مرسوله پیدا نشد');
    if (p.status !== 'WAITING') throw new ConflictException('این مرسوله دیگر در لابی نیست');
    await this.prisma.$transaction(async (tx) => {
      await tx.package.update({ where: { id }, data: { status: 'RETURNED', override: reason.trim(), handedById: userId, pickedUpAt: new Date() } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'package.return', targetType: 'Package', targetId: id, payload: { reason } });
    });
    await this.inbox.toUnits(buildingId, [p.unitId], { kind: 'package', refType: 'package', refId: id, link: '/concierge', title: 'مرسوله برگشت داده شد', body: reason.trim() });
    return { ok: true };
  }

  // ---------- visitors ----------

  /** The desk tells a unit someone is here. A valid standing pass lets them up at once; otherwise the unit is asked in the app. */
  async announce(buildingId: string, input: { unitId: string; name: string; kind?: string; plate?: string; note?: string; passId?: string }, userId: string, roles: Role[]) {
    this.mustDesk(roles);
    const unit = await this.unit(buildingId, input.unitId);
    let pass = null as null | { id: string; name: string };
    if (input.passId) {
      pass = (await this.passesOn(buildingId, tehranDate())).find((p) => p.id === input.passId && p.unitId === unit.id) ?? null;
      if (!pass) throw new BadRequestException('این مجوز امروز برای این واحد معتبر نیست');
    }
    const kind = input.kind && KIND_FA[input.kind] ? input.kind : 'GUEST';
    const name = (pass?.name ?? input.name).trim();
    const status: VisitStatus = pass ? 'ADMITTED' : 'ASKING';
    const v = await this.prisma.$transaction(async (tx) => {
      const v = await tx.visit.create({
        data: { buildingId, unitId: unit.id, name, kind, plate: input.plate?.trim() || null, note: input.note?.trim() || null, status, passId: pass?.id ?? null, createdById: userId, askedAt: pass ? null : new Date(), arrivedAt: pass ? new Date() : null },
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'visit.announce', targetType: 'Visit', targetId: v.id, payload: { unit: unit.number, pass: !!pass } });
      return v;
    });
    await this.inbox.toUnits(buildingId, [unit.id], pass
      ? { kind: 'visit', refType: 'visit', refId: v.id, link: '/concierge', title: `${name} وارد شد`, body: 'مهمان دائمی شما؛ لابی راهنمایی‌اش کرد.' }
      : {
          kind: 'visit-ask', urgent: true, refType: 'visit', refId: v.id, link: `/concierge#visit-${v.id}`,
          title: `${KIND_FA[kind]} در لابی منتظر شماست`, body: `${name}${input.note?.trim() ? ` · ${input.note.trim()}` : ''}`,
          sms: `اُرُسی: ${name} در لابی منتظر واحد ${faDigits(unit.number)} است. در اپ جواب دهید.`,
        });
    return this.visitView({ ...v, unit });
  }

  /** A resident tells the desk someone is coming on a day. */
  async expect(buildingId: string, input: { unitId?: string; name: string; phone?: string; on: string; note?: string }, userId: string) {
    const unitId = await this.residentUnit(buildingId, userId, input.unitId);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.on) || input.on < tehranDate() || input.on > tehranDate(new Date(Date.now() + 60 * 86_400_000))) throw new BadRequestException('روز آمدن را درست انتخاب کنید (تا ۶۰ روز آینده)');
    const v = await this.prisma.visit.create({ data: { buildingId, unitId, name: input.name.trim(), phone: input.phone?.trim() || null, note: input.note?.trim() || null, expectedOn: input.on, status: 'EXPECTED', createdById: userId } });
    return this.visitView({ ...v, unit: await this.unit(buildingId, unitId) });
  }

  /** The unit answers the desk from the app. */
  async answer(buildingId: string, id: string, input: { answer: 'ADMIT' | 'WAIT' | 'DECLINE'; note?: string }, userId: string) {
    const v = await this.prisma.visit.findFirst({ where: { id, buildingId }, include: { unit: { select: { id: true, number: true, block: true } } } });
    if (!v || !(await this.unitsOf(buildingId, userId)).includes(v.unitId)) throw new NotFoundException('پیدا نشد');
    if (v.status !== 'ASKING') throw new ConflictException('لابی دیگر منتظر جواب نیست');
    const status: VisitStatus = input.answer === 'ADMIT' ? 'ADMITTED' : input.answer === 'DECLINE' ? 'TURNED_AWAY' : 'ASKING';
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } });
    const n = await this.prisma.visit.updateMany({
      where: { id, status: 'ASKING' },
      data: { status, answer: input.answer, answerNote: input.note?.trim() || null, answeredAt: new Date(), answeredBy: me?.displayName ?? null, ...(status === 'ADMITTED' ? { arrivedAt: new Date() } : {}) },
    });
    if (!n.count) throw new ConflictException('لابی همین حالا تصمیم گرفت');
    const say = { ADMIT: 'بفرستید بالا', WAIT: 'چند دقیقه صبر کنند، می‌آیم', DECLINE: 'راه ندهید' }[input.answer];
    await this.inbox.toRoles(buildingId, { in: ['LOBBY', 'STAFF'] }, { kind: 'visit-answer', urgent: input.answer !== 'WAIT', refType: 'visit', refId: id, link: '/lobby', title: `واحد ${faDigits(v.unit.number)}: ${say}`, body: `${v.name}${input.note?.trim() ? ` · ${input.note.trim()}` : ''}` });
    return this.visitView({ ...v, status, answer: input.answer, answerNote: input.note?.trim() || null });
  }

  /** The desk closes a visit: let in (an expected guest arrived, or the unit said so on the phone), turned away, or left. */
  async deskMove(buildingId: string, id: string, input: { to: 'ADMITTED' | 'TURNED_AWAY' | 'LEFT'; note?: string }, userId: string, roles: Role[]) {
    this.mustDesk(roles);
    const v = await this.prisma.visit.findFirst({ where: { id, buildingId }, include: { unit: { select: { id: true, number: true, block: true } } } });
    if (!v) throw new NotFoundException('پیدا نشد');
    const from: Record<typeof input.to, VisitStatus[]> = { ADMITTED: ['EXPECTED', 'ASKING'], TURNED_AWAY: ['ASKING', 'EXPECTED'], LEFT: ['ADMITTED'] };
    if (!from[input.to].includes(v.status)) throw new ConflictException('این کار در این وضعیت ممکن نیست');
    // Letting someone up without the unit's yes needs a reason the unit will read.
    if (input.to === 'ADMITTED' && v.status === 'ASKING' && v.answer !== 'ADMIT' && (input.note?.trim().length ?? 0) < 4) throw new BadRequestException('بنویسید واحد چطور اجازه داد (مثلاً تلفنی)');
    const n = await this.prisma.visit.updateMany({
      where: { id, status: v.status },
      data: { status: input.to, ...(input.to === 'ADMITTED' ? { arrivedAt: new Date() } : input.to === 'LEFT' ? { leftAt: new Date() } : {}), ...(input.note?.trim() ? { note: [v.note, input.note.trim()].filter(Boolean).join(' · ') } : {}) },
    });
    if (!n.count) throw new ConflictException('وضعیت همین حالا عوض شد');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'visit.move', targetType: 'Visit', targetId: id, payload: { from: v.status, to: input.to } });
    if (input.to === 'ADMITTED')
      await this.inbox.toUnits(buildingId, [v.unitId], { kind: 'visit', refType: 'visit', refId: id, link: '/concierge', title: `${v.name} رسید و راهنمایی شد`, body: input.note?.trim() || (v.status === 'EXPECTED' ? 'همان مهمانی که خبر داده بودید.' : null) });
    return { ok: true };
  }

  async cancelVisit(buildingId: string, id: string, userId: string) {
    const v = await this.prisma.visit.findFirst({ where: { id, buildingId } });
    if (!v || !(await this.unitsOf(buildingId, userId)).includes(v.unitId)) throw new NotFoundException('پیدا نشد');
    if (v.status !== 'EXPECTED') throw new ConflictException('فقط مهمانی که هنوز نیامده لغو می‌شود');
    await this.prisma.visit.update({ where: { id }, data: { status: 'CANCELED' } });
    return { ok: true };
  }

  // ---------- standing passes and the unit's note to the desk ----------

  async addPass(buildingId: string, input: { unitId?: string; name: string; phone?: string; days?: number[]; from?: string; to?: string; until?: string; note?: string }, userId: string) {
    const unitId = await this.residentUnit(buildingId, userId, input.unitId);
    const days = [...new Set(input.days ?? [])];
    if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new BadRequestException('روز هفته نامعتبر است');
    for (const t of [input.from, input.to]) if (t && !HHMM.test(t)) throw new BadRequestException('ساعت را به شکل ۰۸:۰۰ بنویسید');
    const active = await this.prisma.visitorPass.count({ where: { unitId, active: true } });
    if (active >= 10) throw new ConflictException('هر واحد حداکثر ۱۰ مهمان دائمی دارد');
    const p = await this.prisma.visitorPass.create({
      data: { buildingId, unitId, name: input.name.trim(), phone: input.phone?.trim() || null, days, from: input.from || null, to: input.to || null, until: input.until ? new Date(input.until) : null, note: input.note?.trim() || null, createdById: userId },
    });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'pass.create', targetType: 'VisitorPass', targetId: p.id });
    return p;
  }

  async revokePass(buildingId: string, id: string, userId: string, roles: Role[]) {
    const p = await this.prisma.visitorPass.findFirst({ where: { id, buildingId } });
    if (!p) throw new NotFoundException('پیدا نشد');
    const mine = (await this.unitsOf(buildingId, userId)).includes(p.unitId);
    if (!mine && !roles.some((r) => r === 'MANAGER' || r === 'BOARD' || r === 'ADMIN')) throw new ForbiddenException('فقط اهل همان واحد');
    await this.prisma.visitorPass.update({ where: { id }, data: { active: false } });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'pass.revoke', targetType: 'VisitorPass', targetId: id });
    return { ok: true };
  }

  async setDeskNote(buildingId: string, input: { unitId?: string; text?: string; quietFrom?: string; quietTo?: string; holdPackages?: boolean }, userId: string) {
    const unitId = await this.residentUnit(buildingId, userId, input.unitId);
    for (const t of [input.quietFrom, input.quietTo]) if (t && !HHMM.test(t)) throw new BadRequestException('ساعت را به شکل ۲۲:۰۰ بنویسید');
    if (!!input.quietFrom !== !!input.quietTo) throw new BadRequestException('شروع و پایان ساعت سکوت را با هم بنویسید');
    const data = { text: input.text?.trim() || null, quietFrom: input.quietFrom || null, quietTo: input.quietTo || null, holdPackages: input.holdPackages ?? true, updatedById: userId };
    return this.prisma.deskNote.upsert({ where: { unitId }, create: { unitId, ...data }, update: data });
  }

  /** Everything the lobby holds for the person's units. */
  async mine(buildingId: string, userId: string) {
    await this.sweep(buildingId);
    const units = await this.unitsOf(buildingId, userId);
    if (!units.length) return { units: [], packages: [], visits: [], passes: [], notes: [] };
    const [packages, visits, passes, notes, unitRows] = await Promise.all([
      this.prisma.package.findMany({ where: { unitId: { in: units }, OR: [{ status: 'WAITING' }, { pickedUpAt: { gte: new Date(Date.now() - 14 * 86_400_000) } }] }, include: { unit: { select: { id: true, number: true, block: true } } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.visit.findMany({ where: { unitId: { in: units }, OR: [{ status: { in: ['ASKING', 'EXPECTED'] } }, { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }] }, include: { unit: { select: { id: true, number: true, block: true } } }, orderBy: { createdAt: 'desc' }, take: 40 }),
      this.prisma.visitorPass.findMany({ where: { unitId: { in: units }, active: true }, orderBy: { createdAt: 'asc' } }),
      this.prisma.deskNote.findMany({ where: { unitId: { in: units } } }),
      this.prisma.unit.findMany({ where: { id: { in: units } }, select: { id: true, number: true, block: true } }),
    ]);
    return { units: unitRows, packages: packages.map((p) => this.pkgView(p, true)), visits: visits.map((v) => this.visitView(v)), passes, notes };
  }

  // ---------- shift log and notices ----------

  async addLog(buildingId: string, input: { kind?: string; text: string }, userId: string, roles: Role[]) {
    this.mustDesk(roles);
    const kind = ['note', 'handover', 'incident'].includes(input.kind ?? '') ? input.kind! : 'note';
    const n = await this.prisma.shiftNote.create({ data: { buildingId, authorId: userId, kind, text: input.text.trim() } });
    // An incident reaches the manager and the board at once.
    if (kind === 'incident') await this.inbox.toRoles(buildingId, { in: ['MANAGER', 'BOARD'] }, { kind: 'incident', urgent: true, link: '/lobby', title: 'گزارش رویداد از لابی', body: n.text.slice(0, 200), refType: 'shift', refId: n.id });
    return n;
  }

  async log(buildingId: string, roles: Role[]) {
    if (!atDesk(roles) && !roles.includes('ACCOUNTANT')) throw new ForbiddenException('دفتر شیفت برای لابی و مدیریت است');
    const rows = await this.prisma.shiftNote.findMany({ where: { buildingId }, include: { author: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((l) => ({ id: l.id, kind: l.kind, text: l.text, at: l.createdAt, by: l.author.displayName }));
  }

  async sendNotice(buildingId: string, input: { title: string; body?: string; audience: Audience; urgent?: boolean }, userId: string, roles: Role[]) {
    if (!roles.some((r) => NOTICE_ROLES.includes(r))) throw new ForbiddenException('اطلاعیه را لابی یا مدیریت می‌فرستد');
    const a = input.audience as Record<string, unknown>;
    let where: Prisma.UnitWhereInput;
    if (a?.all === true) where = { buildingId };
    else if (Array.isArray(a?.blocks) && a.blocks.length) where = { buildingId, block: { in: a.blocks as string[] } };
    else if (Array.isArray(a?.units) && a.units.length) where = { buildingId, id: { in: a.units as string[] } };
    else throw new BadRequestException('گیرنده را انتخاب کنید: همه، بلوک یا واحد');
    const units = await this.prisma.unit.findMany({ where, select: { id: true } });
    if (!units.length) throw new BadRequestException('واحدی با این انتخاب پیدا نشد');
    const n = await this.prisma.notice.create({ data: { buildingId, authorId: userId, title: input.title.trim(), body: input.body?.trim() || null, audience: input.audience as unknown as Prisma.InputJsonValue, urgent: !!input.urgent } });
    const sent = await this.inbox.toUnits(buildingId, units.map((u) => u.id), {
      kind: 'notice', urgent: !!input.urgent, refType: 'notice', refId: n.id, title: n.title, body: n.body,
      ...(input.urgent ? { sms: `اُرُسی: ${n.title}` } : {}),
    });
    await this.prisma.notice.update({ where: { id: n.id }, data: { recipients: sent } });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'notice.send', targetType: 'Notice', targetId: n.id, payload: { units: units.length, people: sent, urgent: !!input.urgent } });
    return { id: n.id, units: units.length, people: sent };
  }

  /** Recent notices with how many have read them. */
  async notices(buildingId: string, take = 20) {
    const rows = await this.prisma.notice.findMany({ where: { buildingId }, include: { author: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' }, take });
    const reads = await this.prisma.notification.groupBy({ by: ['refId'], where: { refType: 'notice', refId: { in: rows.map((r) => r.id) }, readAt: { not: null } }, _count: { _all: true } });
    return rows.map((r) => ({ id: r.id, title: r.title, body: r.body, audience: r.audience, urgent: r.urgent, at: r.createdAt, by: r.author.displayName, recipients: r.recipients, read: reads.find((x) => x.refId === r.id)?._count._all ?? 0 }));
  }

  async setBlock(buildingId: string, unitIds: string[], block: string | null, userId: string, roles: Role[]) {
    if (!roles.some((r) => r === 'MANAGER' || r === 'BOARD' || r === 'ADMIN')) throw new ForbiddenException('بلوک‌ها را مدیر تعیین می‌کند');
    const r = await this.prisma.unit.updateMany({ where: { buildingId, id: { in: unitIds } }, data: { block: block?.trim() || null } });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'unit.block', targetType: 'Building', targetId: buildingId, payload: { units: r.count, block } });
    return { updated: r.count };
  }

  // ---------- upkeep ----------

  /** On read: one reminder for a package left too long (perishables after a few hours). */
  async sweep(buildingId: string) {
    const now = Date.now();
    const due = await this.prisma.package.findMany({
      where: { buildingId, status: 'WAITING', remindedAt: null, OR: [{ createdAt: { lt: new Date(now - REMIND_AFTER_H * H) } }, { perishable: true, createdAt: { lt: new Date(now - REMIND_PERISHABLE_H * H) } }] },
      include: { unit: { select: { number: true } } },
    });
    for (const p of due) {
      const n = await this.prisma.package.updateMany({ where: { id: p.id, remindedAt: null }, data: { remindedAt: new Date() } });
      if (!n.count) continue;
      await this.inbox.toUnits(buildingId, [p.unitId], {
        kind: 'package', urgent: p.perishable, refType: 'package', refId: p.id, link: '/concierge', title: 'مرسوله هنوز در لابی منتظر شماست',
        body: `کد تحویل: ${faDigits(p.code)}`, sms: `اُرُسی: مرسولهٔ واحد ${faDigits(p.unit.number)} هنوز در لابی است. کد: ${faDigits(p.code)}`,
      });
    }
  }

  // ---------- internals ----------

  private mustDesk(roles: Role[]) {
    if (!atDesk(roles)) throw new ForbiddenException('این بخش برای لابی، سرایدار و مدیریت است');
  }

  private async unit(buildingId: string, unitId: string) {
    const u = await this.prisma.unit.findFirst({ where: { id: unitId, buildingId }, select: { id: true, number: true, block: true } });
    if (!u) throw new BadRequestException('واحد پیدا نشد');
    return u;
  }

  private async unitsOf(buildingId: string, userId: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, unitId: { not: null }, role: { in: RESIDENT } }, select: { unitId: true } });
    return [...new Set(ms.map((m) => m.unitId!))];
  }

  private async residentUnit(buildingId: string, userId: string, unitId?: string) {
    const units = await this.unitsOf(buildingId, userId);
    if (!units.length) throw new ForbiddenException('این کار برای ساکنان واحدهاست');
    if (unitId) {
      if (!units.includes(unitId)) throw new ForbiddenException('این واحد مال شما نیست');
      return unitId;
    }
    if (units.length > 1) throw new BadRequestException('واحد را انتخاب کنید');
    return units[0];
  }

  private async passesOn(buildingId: string, date: string) {
    const wd = weekday(date);
    const rows = await this.prisma.visitorPass.findMany({ where: { buildingId, active: true, OR: [{ until: null }, { until: { gte: new Date(`${date}T00:00:00Z`) } }] }, include: { unit: { select: { id: true, number: true, block: true } } } });
    return rows.filter((p) => !p.days.length || p.days.includes(wd));
  }

  private pkgView(p: { id: string; number: number; carrier: string | null; description: string | null; shelf: string | null; perishable: boolean; code: string; status: string; createdAt: Date; pickedUpAt: Date | null; pickedUpBy: string | null; override: string | null; remindedAt: Date | null; unit: { id: string; number: string; block: string | null } }, withCode: boolean) {
    return { id: p.id, number: p.number, carrier: p.carrier, description: p.description, shelf: p.shelf, perishable: p.perishable, status: p.status, createdAt: p.createdAt, pickedUpAt: p.pickedUpAt, pickedUpBy: p.pickedUpBy, override: p.override, remindedAt: p.remindedAt, unit: p.unit, ...(withCode ? { code: p.code } : {}) };
  }

  private visitView(v: { id: string; name: string; phone?: string | null; plate: string | null; kind: string; status: VisitStatus; expectedOn: string | null; note: string | null; passId: string | null; askedAt: Date | null; answer: string | null; answerNote: string | null; answeredAt?: Date | null; answeredBy?: string | null; arrivedAt: Date | null; leftAt?: Date | null; createdAt: Date; unit: { id: string; number: string; block: string | null } }) {
    return { id: v.id, name: v.name, plate: v.plate, kind: v.kind, kindFa: KIND_FA[v.kind] ?? v.kind, status: v.status, expectedOn: v.expectedOn, note: v.note, pass: !!v.passId, askedAt: v.askedAt, answer: v.answer, answerNote: v.answerNote, answeredBy: v.answeredBy ?? null, arrivedAt: v.arrivedAt, leftAt: v.leftAt ?? null, createdAt: v.createdAt, unit: v.unit };
  }
}
