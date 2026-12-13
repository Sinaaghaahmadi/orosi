import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Role, SpotKind } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ALERTS_PER_HOUR, HOLD_AHEAD_DAYS, HOLD_MAX_HOURS, HOLDS_PER_UNIT, normalizePlate, overlaps, VEHICLES_PER_UNIT } from './policy.js';

const H = 3600_000;
const DAY = 24 * H;
const RESIDENT: Role[] = ['OWNER', 'TENANT', 'PROXY'];
const DESK: Role[] = ['LOBBY', 'STAFF', 'MANAGER', 'BOARD', 'ADMIN'];
const MANAGE: Role[] = ['MANAGER', 'ADMIN'];
const is = (roles: Role[], set: Role[]) => roles.some((r) => set.includes(r));
/** «12ب345-67» → «۱۲ ب ۳۴۵ ـ ۶۷», for messages */
export const plateFa = (p: string) => faDigits(p.replace(/^(\d{2})(\D+)(\d{3})-(\d{2})$/, '$1 $2 $3 ـ $4'));
const clock = (d: Date) => faDigits(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(d));

/** «پارکینگ»: each unit's spaces and cars, guest spaces by the hour, plate lookup at the desk, and «your car is blocking». */
@Injectable()
export class ParkingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  // ---------- the resident ----------

  async mine(buildingId: string, userId: string) {
    const unitIds = await this.unitsOf(buildingId, userId);
    const now = new Date();
    const [units, holds, guestSpots, alertsOnMe, mySent] = await Promise.all([
      this.prisma.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, number: true, spots: { where: { active: true }, select: { id: true, code: true, level: true } }, vehicles: { select: { id: true, plate: true, label: true }, orderBy: { createdAt: 'asc' } } }, orderBy: { number: 'asc' } }),
      this.prisma.parkingHold.findMany({ where: { unitId: { in: unitIds }, cancelledAt: null, endsAt: { gt: now } }, include: { spot: { select: { code: true, level: true } }, unit: { select: { number: true } } }, orderBy: { startsAt: 'asc' } }),
      this.prisma.parkingSpot.count({ where: { buildingId, kind: 'GUEST', active: true } }),
      this.prisma.parkingAlert.findMany({ where: { buildingId, unitId: { in: unitIds }, createdAt: { gt: new Date(now.getTime() - 2 * H) } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.parkingAlert.findMany({ where: { buildingId, reporterId: userId, createdAt: { gt: new Date(now.getTime() - DAY) } }, orderBy: { createdAt: 'desc' }, take: 5 }),
    ]);
    return {
      units,
      holds: holds.map((h) => this.holdView(h, true)),
      guestSpots,
      alertsOnMe: alertsOnMe.map((a) => ({ id: a.id, plate: a.plate, note: a.note, answer: a.answer, createdAt: a.createdAt })),
      sent: mySent.map((a) => ({ id: a.id, plate: a.plate, found: !!a.unitId, answer: a.answer, answeredAt: a.answeredAt, createdAt: a.createdAt })),
      limits: { holdsPerUnit: HOLDS_PER_UNIT, maxHours: HOLD_MAX_HOURS, aheadDays: HOLD_AHEAD_DAYS, vehiclesPerUnit: VEHICLES_PER_UNIT },
    };
  }

  async addVehicle(buildingId: string, input: { unitId?: string; plate: string; label?: string }, userId: string, roles: Role[]) {
    const unitId = is(roles, MANAGE) && input.unitId ? await this.unitIn(buildingId, input.unitId) : await this.residentUnit(buildingId, userId, input.unitId);
    const plate = normalizePlate(input.plate);
    if (!plate) throw new BadRequestException('پلاک را مثل «۱۲ ب ۳۴۵ ـ ۶۷» بنویسید');
    if ((await this.prisma.vehicle.count({ where: { unitId } })) >= VEHICLES_PER_UNIT) throw new ConflictException(`هر واحد حداکثر ${faDigits(VEHICLES_PER_UNIT)} خودرو ثبت می‌کند`);
    try {
      const v = await this.prisma.vehicle.create({ data: { buildingId, unitId, plate, label: input.label?.trim() || null, createdById: userId } });
      await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'parking.vehicle.add', targetType: 'Vehicle', targetId: v.id, payload: { unitId, plate } });
      return { id: v.id, plate: v.plate, label: v.label };
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('این پلاک در ساختمان ثبت شده است؛ اگر خودرو فروخته شده، از مدیر بخواهید آن را بردارد');
      throw e;
    }
  }

  async removeVehicle(buildingId: string, id: string, userId: string, roles: Role[]) {
    const v = await this.prisma.vehicle.findFirst({ where: { id, buildingId } });
    if (!v) throw new NotFoundException();
    if (!is(roles, MANAGE) && !(await this.unitsOf(buildingId, userId)).includes(v.unitId)) throw new ForbiddenException();
    await this.prisma.vehicle.delete({ where: { id } });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'parking.vehicle.remove', targetType: 'Vehicle', targetId: id, payload: { unitId: v.unitId, plate: v.plate } });
    return { ok: true };
  }

  // ---------- guest spaces ----------

  /** The guest spaces on a Tehran day and when they are taken; whose they are is for the desk. */
  async guestDay(buildingId: string, day: string, roles: Role[]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new BadRequestException();
    const from = new Date(`${day}T00:00:00+03:30`);
    const to = new Date(from.getTime() + DAY);
    const desk = is(roles, DESK);
    const spots = await this.prisma.parkingSpot.findMany({
      where: { buildingId, kind: 'GUEST', active: true },
      include: { holds: { where: { cancelledAt: null, startsAt: { lt: to }, endsAt: { gt: from } }, include: { unit: { select: { number: true } }, spot: { select: { code: true, level: true } } }, orderBy: { startsAt: 'asc' } } },
      orderBy: { code: 'asc' },
    });
    return spots.map((s) => ({ id: s.id, code: s.code, level: s.level, holds: s.holds.map((h) => (desk ? this.holdView(h, true) : { startsAt: h.startsAt, endsAt: h.endsAt })) }));
  }

  async hold(buildingId: string, input: { unitId?: string; spotId?: string; startsAt: string; hours: number; guestName?: string; plate?: string }, userId: string, roles: Role[]) {
    const desk = is(roles, DESK);
    const unitId = desk && input.unitId ? await this.unitIn(buildingId, input.unitId) : await this.residentUnit(buildingId, userId, input.unitId);
    const startsAt = new Date(input.startsAt);
    const now = Date.now();
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < now - H || startsAt.getTime() > now + HOLD_AHEAD_DAYS * DAY) throw new BadRequestException(`جای مهمان را تا ${faDigits(HOLD_AHEAD_DAYS)} روز آینده می‌شود گرفت`);
    if (!Number.isInteger(input.hours) || input.hours < 1 || input.hours > HOLD_MAX_HOURS) throw new BadRequestException(`بین ۱ تا ${faDigits(HOLD_MAX_HOURS)} ساعت`);
    const endsAt = new Date(startsAt.getTime() + input.hours * H);
    const plate = input.plate?.trim() ? normalizePlate(input.plate) : null;
    if (input.plate?.trim() && !plate) throw new BadRequestException('پلاک مهمان درست نیست');
    const h = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:parking:' + buildingId}, 0))::text AS locked`;
      if (!desk) {
        const mine = await tx.parkingHold.count({ where: { unitId, cancelledAt: null, endsAt: { gt: new Date(now) } } });
        if (mine >= HOLDS_PER_UNIT) throw new ConflictException(`هر واحد هم‌زمان ${faDigits(HOLDS_PER_UNIT)} نوبت جای مهمان دارد`);
      }
      const spots = await tx.parkingSpot.findMany({
        where: { buildingId, kind: 'GUEST', active: true, ...(input.spotId ? { id: input.spotId } : {}) },
        include: { holds: { where: { cancelledAt: null, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, select: { startsAt: true, endsAt: true } } },
        orderBy: { code: 'asc' },
      });
      if (!spots.length) throw new NotFoundException('جای مهمانی تعریف نشده است');
      const free = spots.find((s) => !s.holds.some((x) => overlaps(x, { startsAt, endsAt })));
      if (!free) throw new ConflictException(input.spotId ? 'این جا در آن ساعت گرفته شده است' : 'در این ساعت همهٔ جاهای مهمان پر است');
      const row = await tx.parkingHold.create({ data: { buildingId, spotId: free.id, unitId, startsAt, endsAt, guestName: input.guestName?.trim() || null, plate, createdById: userId }, include: { spot: { select: { code: true, level: true } }, unit: { select: { number: true } } } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'parking.hold', targetType: 'ParkingHold', targetId: row.id, payload: { unitId, spot: free.code, startsAt: startsAt.toISOString(), hours: input.hours } });
      return row;
    });
    if (!desk) {
      await this.inbox.toRoles(buildingId, { in: ['LOBBY'] }, {
        kind: 'parking', refType: 'hold', refId: h.id, link: '/parking',
        title: `جای مهمان ${h.spot.code} برای واحد ${faDigits(h.unit.number)}`,
        body: `${clock(h.startsAt)} تا ${clock(h.endsAt)}${h.guestName ? ` · ${h.guestName}` : ''}${h.plate ? ` · ${plateFa(h.plate)}` : ''}`,
      }, undefined, userId);
    }
    return this.holdView(h, true);
  }

  async cancelHold(buildingId: string, id: string, userId: string, roles: Role[]) {
    const h = await this.prisma.parkingHold.findFirst({ where: { id, buildingId } });
    if (!h) throw new NotFoundException();
    if (!is(roles, DESK) && !(await this.unitsOf(buildingId, userId)).includes(h.unitId)) throw new ForbiddenException();
    const r = await this.prisma.parkingHold.updateMany({ where: { id, cancelledAt: null }, data: { cancelledAt: new Date() } });
    if (r.count !== 1) throw new ConflictException('این نوبت قبلاً لغو شده است');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'parking.hold.cancel', targetType: 'ParkingHold', targetId: id, payload: {} });
    return { ok: true };
  }

  // ---------- «a car is blocking mine» ----------

  /**
   * Anyone in the building types the plate. The car's unit hears at once (urgent, and by text); the reporter only
   * learns that someone was told, never which unit. A plate nobody registered goes to the desk.
   */
  async alert(buildingId: string, input: { plate: string; note?: string }, userId: string) {
    const plate = normalizePlate(input.plate);
    if (!plate) throw new BadRequestException('پلاک را کامل بنویسید');
    const recent = await this.prisma.parkingAlert.count({ where: { buildingId, reporterId: userId, createdAt: { gt: new Date(Date.now() - H) } } });
    if (recent >= ALERTS_PER_HOUR) throw new ConflictException('در یک ساعت گذشته چند بار خبر داده‌اید؛ با لابی تماس بگیرید');
    const note = input.note?.trim().slice(0, 140) || null;
    const v = await this.prisma.vehicle.findUnique({ where: { buildingId_plate: { buildingId, plate } } });
    const guest = v ? null : await this.prisma.parkingHold.findFirst({ where: { buildingId, plate, cancelledAt: null, startsAt: { lte: new Date(Date.now() + H) }, endsAt: { gt: new Date(Date.now() - H) } } });
    const unitId = v?.unitId ?? guest?.unitId ?? null;
    const a = await this.prisma.parkingAlert.create({ data: { buildingId, plate, note, reporterId: userId, unitId } });
    const title = guest ? `خودروی مهمان شما (${plateFa(plate)}) راه یک خودرو را بسته است` : `خودروی شما (${plateFa(plate)}) راه یک خودرو را بسته است`;
    if (unitId) {
      const people = (await this.inbox.occupants(buildingId, [unitId])).get(unitId) ?? [];
      const owners = await this.prisma.membership.findMany({ where: { buildingId, unitId, role: { in: RESIDENT } }, select: { userId: true } });
      await this.inbox.toUsers(buildingId, [...new Set([...people, ...owners.map((o) => o.userId)])].filter((u) => u !== userId), {
        kind: 'parking', refType: 'alert', refId: a.id, link: `/parking#alert-${a.id}`, urgent: true, title, body: note ?? 'لطفاً جابه‌جا کنید.',
        sms: `اُرُسی: ${title}. ${note ?? 'لطفاً جابه‌جا کنید.'}`,
      });
    } else {
      await this.inbox.toRoles(buildingId, { in: ['LOBBY', 'STAFF'] }, {
        kind: 'parking', refType: 'alert', refId: a.id, link: '/parking', urgent: true,
        title: `پلاک ${plateFa(plate)} راه یک خودرو را بسته و در ساختمان ثبت نیست`, body: note,
      }, undefined, userId);
    }
    return { id: a.id, told: unitId ? 'unit' : 'desk' };
  }

  async answerAlert(buildingId: string, id: string, userId: string) {
    const a = await this.prisma.parkingAlert.findFirst({ where: { id, buildingId } });
    if (!a || !a.unitId) throw new NotFoundException();
    if (!(await this.unitsOf(buildingId, userId)).includes(a.unitId)) throw new ForbiddenException();
    const r = await this.prisma.parkingAlert.updateMany({ where: { id, answer: null }, data: { answer: 'COMING', answeredAt: new Date() } });
    if (r.count === 1) {
      await this.inbox.toUsers(buildingId, [a.reporterId], { kind: 'parking', refType: 'alert', refId: a.id, link: '/parking', urgent: true, title: 'صاحب خودرو در راه است', body: plateFa(a.plate) });
    }
    return { ok: true };
  }

  // ---------- the desk and the manager ----------

  async lookup(buildingId: string, raw: string, roles: Role[]) {
    if (!is(roles, DESK)) throw new ForbiddenException();
    const plate = normalizePlate(raw);
    if (!plate) throw new BadRequestException('پلاک کامل نیست');
    const v = await this.prisma.vehicle.findUnique({ where: { buildingId_plate: { buildingId, plate } }, include: { unit: { select: { number: true, block: true, spots: { where: { active: true }, select: { code: true } } } } } });
    if (v) return { plate, kind: 'resident', unit: v.unit.number, block: v.unit.block, label: v.label, spots: v.unit.spots.map((s) => s.code) };
    const now = new Date();
    const h = await this.prisma.parkingHold.findFirst({ where: { buildingId, plate, cancelledAt: null, endsAt: { gt: new Date(now.getTime() - H) }, startsAt: { lt: new Date(now.getTime() + DAY) } }, include: { unit: { select: { number: true } }, spot: { select: { code: true, level: true } } }, orderBy: { startsAt: 'asc' } });
    if (h) return { plate, kind: 'guest', unit: h.unit.number, guestName: h.guestName, spot: h.spot.code, startsAt: h.startsAt, endsAt: h.endsAt };
    return { plate, kind: 'unknown' };
  }

  async spots(buildingId: string, roles: Role[]) {
    if (!is(roles, DESK)) throw new ForbiddenException();
    const now = new Date();
    const rows = await this.prisma.parkingSpot.findMany({
      where: { buildingId },
      include: { unit: { select: { id: true, number: true } }, holds: { where: { cancelledAt: null, startsAt: { lte: now }, endsAt: { gt: now } }, include: { unit: { select: { number: true } }, spot: { select: { code: true, level: true } } }, take: 1 } },
      orderBy: [{ kind: 'asc' }, { code: 'asc' }],
    });
    return rows.map((s) => ({ id: s.id, code: s.code, level: s.level, kind: s.kind, active: s.active, note: s.note, unit: s.unit, now: s.holds[0] ? this.holdView(s.holds[0], true) : null }));
  }

  async addSpots(buildingId: string, input: { codes: string[]; kind: SpotKind; level?: string }, userId: string, roles: Role[]) {
    if (!is(roles, MANAGE)) throw new ForbiddenException('جاهای پارک را مدیر تعریف می‌کند');
    const codes = [...new Set(input.codes.map((c) => c.trim().toUpperCase()).filter(Boolean))];
    if (!codes.length || codes.length > 300 || codes.some((c) => c.length > 12)) throw new BadRequestException('شماره‌ها را درست بنویسید');
    const r = await this.prisma.parkingSpot.createMany({ data: codes.map((code) => ({ buildingId, code, kind: input.kind, level: input.level?.trim() || null })), skipDuplicates: true });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'parking.spots.add', targetType: 'Building', targetId: buildingId, payload: { added: r.count, kind: input.kind } });
    return { added: r.count, skipped: codes.length - r.count };
  }

  async updateSpot(buildingId: string, id: string, input: { unitId?: string | null; kind?: SpotKind; note?: string | null; active?: boolean }, userId: string, roles: Role[]) {
    if (!is(roles, MANAGE)) throw new ForbiddenException('جاهای پارک را مدیر تعریف می‌کند');
    const s = await this.prisma.parkingSpot.findFirst({ where: { id, buildingId } });
    if (!s) throw new NotFoundException();
    const data: Prisma.ParkingSpotUncheckedUpdateInput = {};
    if (input.unitId !== undefined) data.unitId = input.unitId ? await this.unitIn(buildingId, input.unitId) : null;
    if (input.kind) data.kind = input.kind;
    if (input.note !== undefined) data.note = input.note?.trim() || null;
    if (input.active !== undefined) data.active = input.active;
    if ((input.kind ?? s.kind) === 'GUEST') data.unitId = null;
    await this.prisma.parkingSpot.update({ where: { id }, data });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'parking.spot.update', targetType: 'ParkingSpot', targetId: id, payload: { ...input } });
    return { ok: true };
  }

  // ---------- helpers ----------

  private holdView(h: { id: string; startsAt: Date; endsAt: Date; guestName: string | null; plate: string | null; unitId: string; cancelledAt: Date | null; spot: { code: string; level: string | null }; unit: { number: string } }, full: boolean) {
    return { id: h.id, startsAt: h.startsAt, endsAt: h.endsAt, spot: h.spot.code, level: h.spot.level, ...(full ? { unit: h.unit.number, unitId: h.unitId, guestName: h.guestName, plate: h.plate } : {}) };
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

  private async unitIn(buildingId: string, unitId: string) {
    const u = await this.prisma.unit.findFirst({ where: { id: unitId, buildingId }, select: { id: true } });
    if (!u) throw new NotFoundException('واحد پیدا نشد');
    return u.id;
  }
}
