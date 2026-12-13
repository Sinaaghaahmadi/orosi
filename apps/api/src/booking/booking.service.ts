import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import { InboxService } from '../inbox/inbox.service.js';
import { parseRial, rialToString } from '../common/money.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { BookingMode, BookingStatus, FacilityKind, Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  atDesk,
  AUDIENCE_FA,
  canManage,
  checkHours,
  DAY,
  fits,
  HOLDING,
  type HoursWindow,
  slotsOn,
  STATUS_FA,
  STRIKE_WINDOW_DAYS,
  tehranDate,
  weekStart,
} from './policy.js';

type Tx = Prisma.TransactionClient;
const MIN = 60_000;
/** A booker may check in from this long before the session. */
const CHECKIN_EARLY_MS = 30 * MIN;
/** The desk may mark a no-show once this much of the session has passed. */
const NO_SHOW_AFTER_MS = 15 * MIN;
const RESIDENT_ROLES: Role[] = ['OWNER', 'TENANT', 'PROXY'];

export interface FacilityInput {
  name: string;
  kind: FacilityKind;
  mode: BookingMode;
  capacity: number;
  slotMinutes: number;
  hours: unknown;
  advanceDays?: number;
  cancelHours?: number;
  weeklyCap?: number;
  maxGuests?: number;
  feeRial?: string;
  depositRial?: string;
  needsApproval?: boolean;
  debtGate?: boolean;
  checkIn?: boolean;
  strikeLimit?: number;
  rules?: string | null;
  active?: boolean;
}

export interface BookInput {
  startAt: string;
  unitId?: string;
  people?: number;
  /** the rules version the person agreed to; must be the current one when the facility has rules */
  acceptRules?: number;
  /** join the waitlist when the session is full */
  waitlist?: boolean;
  note?: string;
}

const bookingInclude = {
  facility: { select: { id: true, name: true, kind: true, mode: true, cancelHours: true, checkIn: true } },
  unit: { select: { id: true, number: true } },
  user: { select: { id: true, displayName: true } },
} satisfies Prisma.BookingInclude;
type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

/** «تالار»: booking shared spaces (pool, gym, sauna) and exclusive ones (hall, BBQ, roof). */
@Injectable()
export class BookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sms: SmsService,
    @Optional() private readonly inbox?: InboxService,
  ) {}

  // ---------- facilities ----------

  async facilities(buildingId: string, roles: Role[]) {
    await this.sweep(buildingId);
    const list = await this.prisma.facility.findMany({
      where: { buildingId, ...(canManage(roles) ? {} : { active: true }) },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
    });
    return list.map((f) => this.facilityView(f));
  }

  async facility(buildingId: string, id: string, roles: Role[]) {
    const f = await this.prisma.facility.findFirst({ where: { id, buildingId, ...(canManage(roles) ? {} : { active: true }) } });
    if (!f) throw new NotFoundException('این فضا پیدا نشد');
    const closures = await this.prisma.facilityClosure.findMany({ where: { facilityId: id, endAt: { gt: new Date() } }, orderBy: { startAt: 'asc' } });
    return { ...this.facilityView(f), closures: closures.map((c) => ({ id: c.id, startAt: c.startAt, endAt: c.endAt, reason: c.reason })) };
  }

  async createFacility(buildingId: string, input: FacilityInput, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('فقط مدیر یا هیئت‌مدیره فضا تعریف می‌کند');
    const data = this.facilityData(input);
    return this.prisma.$transaction(async (tx) => {
      const f = await tx.facility.create({ data: { ...data, buildingId } as Prisma.FacilityUncheckedCreateInput });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'facility.create', targetType: 'Facility', targetId: f.id, payload: { name: f.name, kind: f.kind } });
      return this.facilityView(f);
    });
  }

  async updateFacility(buildingId: string, id: string, input: Partial<FacilityInput>, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('فقط مدیر یا هیئت‌مدیره فضا را ویرایش می‌کند');
    const f = await this.prisma.facility.findFirst({ where: { id, buildingId } });
    if (!f) throw new NotFoundException('این فضا پیدا نشد');
    const data = this.facilityData({ ...this.asInput(f), ...input });
    // Changed rules must be agreed to again before the next booking.
    const rulesChanged = (data.rules ?? null) !== (f.rules ?? null);
    return this.prisma.$transaction(async (tx) => {
      const out = await tx.facility.update({ where: { id }, data: { ...data, ...(rulesChanged ? { rulesVersion: { increment: 1 } } : {}) } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'facility.update', targetType: 'Facility', targetId: id, payload: { fields: Object.keys(input), rulesChanged } });
      return this.facilityView(out);
    });
  }

  /** Close a facility for a while (repair, cleaning, a building event). Bookings inside it are canceled and told. */
  async addClosure(buildingId: string, facilityId: string, input: { startAt: string; endAt: string; reason: string }, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('فقط مدیر یا هیئت‌مدیره فضا را می‌بندد');
    const f = await this.prisma.facility.findFirst({ where: { id: facilityId, buildingId } });
    if (!f) throw new NotFoundException('این فضا پیدا نشد');
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    if (!(endAt > startAt)) throw new BadRequestException('پایان باید بعد از شروع باشد');
    if (endAt.getTime() - startAt.getTime() > 180 * DAY) throw new BadRequestException('بیش از ۶ ماه بستن را با غیرفعال کردن فضا انجام دهید');
    const reason = input.reason.trim();
    const hit = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, facilityId);
      const c = await tx.facilityClosure.create({ data: { facilityId, startAt, endAt, reason, createdById: userId } });
      const affected = await tx.booking.findMany({
        where: { facilityId, status: { in: ['PENDING', 'CONFIRMED', 'WAITLIST'] }, startAt: { lt: endAt }, endAt: { gt: startAt } },
        include: { user: { select: { phone: true } } },
      });
      for (const b of affected) {
        await tx.booking.update({ where: { id: b.id }, data: { status: 'CANCELED', reason: `بسته شدن فضا: ${reason}` } });
        await tx.bookingEvent.create({ data: { bookingId: b.id, actorId: userId, kind: 'closure', status: 'CANCELED', note: reason } });
      }
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'facility.close', targetType: 'Facility', targetId: facilityId, payload: { closureId: c.id, canceled: affected.length } });
      return { closure: c, affected };
    });
    await Promise.all(hit.affected.map((b) => this.sms.notify(b.user.phone, `اُرُسی: رزرو ${f.name} در ${this.when(b.startAt)} لغو شد، چون فضا بسته است (${reason}).`)));
    return { id: hit.closure.id, canceled: hit.affected.length };
  }

  async removeClosure(buildingId: string, facilityId: string, closureId: string, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('فقط مدیر یا هیئت‌مدیره');
    const c = await this.prisma.facilityClosure.findFirst({ where: { id: closureId, facilityId, facility: { buildingId } } });
    if (!c) throw new NotFoundException('پیدا نشد');
    await this.prisma.$transaction(async (tx) => {
      await tx.facilityClosure.delete({ where: { id: closureId } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'facility.reopen', targetType: 'Facility', targetId: facilityId, payload: { closureId } });
    });
    return { ok: true };
  }

  // ---------- sessions ----------

  /**
   * The sessions of one Tehran day with what is left in each. Residents see counts only, never who booked;
   * the desk also sees the units.
   */
  async day(buildingId: string, facilityId: string, date: string, userId: string, roles: Role[]) {
    await this.sweep(buildingId);
    const f = await this.prisma.facility.findFirst({ where: { id: facilityId, buildingId, ...(canManage(roles) ? {} : { active: true }) } });
    if (!f) throw new NotFoundException('این فضا پیدا نشد');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('تاریخ نامعتبر است');
    const now = new Date();
    const last = tehranDate(new Date(now.getTime() + f.advanceDays * DAY));
    const slots = slotsOn(date, f.hours as unknown as HoursWindow[], f.slotMinutes);
    if (!slots.length) return { date, open: date <= last, slots: [] };
    const from = slots[0].startAt;
    const to = slots[slots.length - 1].endAt;
    const [bookings, closures, myUnits] = await Promise.all([
      this.prisma.booking.findMany({
        where: { facilityId, startAt: { gte: from, lt: to }, status: { in: [...HOLDING, 'WAITLIST'] } },
        include: { unit: { select: { number: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.facilityClosure.findMany({ where: { facilityId, startAt: { lt: to }, endAt: { gt: from } } }),
      this.unitsOf(buildingId, userId),
    ]);
    const desk = atDesk(roles);
    return {
      date,
      open: date <= last,
      slots: slots.map((s) => {
        const here = bookings.filter((b) => b.startAt.getTime() === s.startAt.getTime());
        const holding = here.filter((b) => HOLDING.includes(b.status));
        const held = { people: holding.reduce((a, b) => a + b.people, 0), bookings: holding.length };
        const closed = closures.find((c) => c.startAt < s.endAt && c.endAt > s.startAt);
        const mine = here.find((b) => myUnits.includes(b.unitId));
        return {
          startAt: s.startAt,
          endAt: s.endAt,
          audience: s.audience,
          people: held.people,
          bookings: held.bookings,
          waitlist: here.length - holding.length,
          left: f.mode === 'EXCLUSIVE' ? (held.bookings ? 0 : 1) : Math.max(0, f.capacity - held.people),
          full: !fits(f.mode, f.capacity, held, 1),
          past: s.startAt <= now,
          closed: closed ? closed.reason : null,
          mine: mine ? { id: mine.id, status: mine.status } : null,
          ...(desk ? { units: holding.map((b) => ({ id: b.id, unit: b.unit.number, people: b.people, status: b.status })) } : {}),
        };
      }),
    };
  }

  async book(buildingId: string, facilityId: string, input: BookInput, userId: string, roles: Role[]) {
    const f = await this.prisma.facility.findFirst({ where: { id: facilityId, buildingId, active: true } });
    if (!f) throw new NotFoundException('این فضا پیدا نشد یا فعلاً رزرو نمی‌پذیرد');
    const unitId = await this.bookingUnit(buildingId, userId, roles, input.unitId);
    const startAt = new Date(input.startAt);
    if (Number.isNaN(startAt.getTime())) throw new BadRequestException('زمان نامعتبر است');
    const now = new Date();
    const date = tehranDate(startAt);
    const slot = slotsOn(date, f.hours as unknown as HoursWindow[], f.slotMinutes).find((s) => s.startAt.getTime() === startAt.getTime());
    if (!slot) throw new BadRequestException('این سانس در برنامهٔ این فضا نیست');
    if (startAt <= now) throw new BadRequestException('این سانس گذشته است');
    if (date > tehranDate(new Date(now.getTime() + f.advanceDays * DAY))) throw new BadRequestException(`رزرو حداکثر ${faDigits(f.advanceDays)} روز جلوتر باز است`);
    if (f.rules && input.acceptRules !== f.rulesVersion) throw new BadRequestException({ message: 'لطفاً قوانین تازهٔ این فضا را بخوانید و بپذیرید', rulesVersion: f.rulesVersion });
    const people = input.people ?? 1;
    if (!Number.isInteger(people) || people < 1) throw new BadRequestException('تعداد نفرات نامعتبر است');
    if (people > 1 + f.maxGuests) throw new BadRequestException(f.maxGuests ? `حداکثر ${faDigits(f.maxGuests)} مهمان همراه مجاز است` : 'این فضا مهمان نمی‌پذیرد');
    if (people > f.capacity) throw new BadRequestException(`ظرفیت این فضا ${faDigits(f.capacity)} نفر است`);

    if (f.debtGate) {
      const due = await this.prisma.statement.findFirst({ where: { unitId, status: { in: ['DUE', 'PARTIAL', 'OVERDUE'] }, dueDate: { lt: now } }, select: { id: true } });
      if (due) throw new ForbiddenException({ message: 'برای رزرو این فضا، ابتدا شارژ سررسیدشده را تسویه کنید', reason: 'debt' });
    }
    if (f.strikeLimit > 0) {
      const since = new Date(now.getTime() - STRIKE_WINDOW_DAYS * DAY);
      const strikes = await this.prisma.booking.findMany({
        where: { unitId, startAt: { gte: since }, OR: [{ status: 'NO_SHOW' }, { lateCancel: true }] },
        orderBy: { startAt: 'asc' },
        select: { startAt: true },
      });
      if (strikes.length >= f.strikeLimit) {
        const until = new Date(strikes[strikes.length - f.strikeLimit].startAt.getTime() + STRIKE_WINDOW_DAYS * DAY);
        throw new ForbiddenException({ message: `به خاطر ${faDigits(strikes.length)} غیبت یا لغو دیرهنگام، رزرو تا ${this.dateFa(until)} بسته است`, reason: 'strikes', until });
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, facilityId);
      const closed = await tx.facilityClosure.findFirst({ where: { facilityId, startAt: { lt: slot.endAt }, endAt: { gt: slot.startAt } } });
      if (closed) throw new ConflictException(`این سانس بسته است: ${closed.reason}`);
      const same = await tx.booking.findMany({ where: { facilityId, startAt, status: { in: [...HOLDING, 'WAITLIST'] } } });
      if (same.some((b) => b.unitId === unitId)) throw new ConflictException('واحد شما در این سانس رزرو دارد');
      if (f.weeklyCap > 0) {
        const ws = weekStart(startAt);
        const used = await tx.booking.count({ where: { facilityId, unitId, status: { in: [...HOLDING, 'WAITLIST'] }, startAt: { gte: ws, lt: new Date(ws.getTime() + 7 * DAY) } } });
        if (used >= f.weeklyCap) throw new ConflictException(`سهم هفتگی هر واحد ${faDigits(f.weeklyCap)} سانس است و پر شده`);
      }
      const holding = same.filter((b) => HOLDING.includes(b.status));
      const held = { people: holding.reduce((a, b) => a + b.people, 0), bookings: holding.length };
      let status: BookingStatus;
      if (fits(f.mode, f.capacity, held, people)) status = f.needsApproval ? 'PENDING' : 'CONFIRMED';
      else if (input.waitlist) status = 'WAITLIST';
      else throw new ConflictException({ message: 'این سانس پر شده است. می‌توانید در صف انتظار بمانید', full: true });

      const b = await tx.booking.create({
        data: {
          buildingId, facilityId, unitId, userId, startAt, endAt: slot.endAt, people, audience: slot.audience, status,
          rulesVersion: f.rulesVersion, feeRial: f.feeRial, depositRial: f.depositRial, note: input.note?.trim() || null,
        },
      });
      await tx.bookingEvent.create({ data: { bookingId: b.id, actorId: userId, kind: 'created', status } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'booking.create', targetType: 'Booking', targetId: b.id, payload: { facilityId, startAt: startAt.toISOString(), people, status } });
      return b;
    });
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
    if (me) {
      const msg =
        created.status === 'CONFIRMED' ? `اُرُسی: رزرو ${f.name} برای ${this.when(startAt)} قطعی شد.` : created.status === 'PENDING' ? `اُرُسی: رزرو ${f.name} برای ${this.when(startAt)} ثبت شد و منتظر تأیید مدیر است.` : `اُرُسی: در صف انتظار ${f.name} برای ${this.when(startAt)} هستید. اگر جا باز شود خبرتان می‌کنیم.`;
      await this.sms.notify(me.phone, msg);
    }
    return this.get(buildingId, created.id, userId, roles);
  }

  // ---------- bookings ----------

  async get(buildingId: string, id: string, userId: string, roles: Role[]) {
    const b = await this.prisma.booking.findFirst({ where: { id, buildingId }, include: { ...bookingInclude, events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, displayName: true } } } } } });
    if (!b) throw new NotFoundException('این رزرو پیدا نشد');
    const desk = atDesk(roles);
    const mineUnit = (await this.unitsOf(buildingId, userId)).includes(b.unitId);
    if (!desk && !mineUnit) throw new NotFoundException('این رزرو پیدا نشد');
    const waitPos = b.status === 'WAITLIST' ? (await this.prisma.booking.count({ where: { facilityId: b.facilityId, startAt: b.startAt, status: 'WAITLIST', createdAt: { lt: b.createdAt } } })) + 1 : null;
    return {
      ...this.view(b),
      waitPos,
      events: b.events.map((e) => ({ kind: e.kind, status: e.status, note: e.note, at: e.createdAt, actor: desk || e.actorId === userId ? e.actor : null })),
      can: this.abilities(b, userId, roles, mineUnit),
    };
  }

  /** The person's own bookings: upcoming first, then the last 30 days. */
  async mine(buildingId: string, userId: string) {
    await this.sweep(buildingId);
    const units = await this.unitsOf(buildingId, userId);
    if (!units.length) return [];
    const rows = await this.prisma.booking.findMany({
      where: { buildingId, unitId: { in: units }, startAt: { gte: new Date(Date.now() - 30 * DAY) } },
      include: bookingInclude,
      orderBy: { startAt: 'asc' },
      take: 100,
    });
    const now = Date.now();
    return [...rows.filter((r) => r.endAt.getTime() > now), ...rows.filter((r) => r.endAt.getTime() <= now).reverse()].map((r) => this.view(r));
  }

  /** The desk: today's sessions, approvals waiting, deposits waiting for an inspection, and 30-day usage. */
  async desk(buildingId: string, roles: Role[], date?: string) {
    if (!atDesk(roles)) throw new ForbiddenException('این صفحه برای مدیر و کارکنان است');
    await this.sweep(buildingId);
    const d = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : tehranDate(new Date());
    const [y, m, dd] = d.split('-').map(Number);
    const from = new Date(Date.UTC(y, m - 1, dd) - 210 * MIN);
    const to = new Date(from.getTime() + DAY);
    const [today, pending, deposits, facilities] = await Promise.all([
      this.prisma.booking.findMany({ where: { buildingId, startAt: { gte: from, lt: to }, status: { in: [...HOLDING, 'NO_SHOW'] } }, include: bookingInclude, orderBy: { startAt: 'asc' } }),
      this.prisma.booking.findMany({ where: { buildingId, status: 'PENDING', startAt: { gt: new Date() } }, include: bookingInclude, orderBy: { startAt: 'asc' } }),
      this.prisma.booking.findMany({ where: { buildingId, depositRial: { gt: 0 }, inspection: null, endAt: { lt: new Date() }, status: { in: ['CONFIRMED', 'ATTENDED'] } }, include: bookingInclude, orderBy: { startAt: 'desc' }, take: 50 }),
      this.prisma.facility.findMany({ where: { buildingId, active: true } }),
    ]);
    return { date: d, today: today.map((r) => this.view(r)), pending: pending.map((r) => this.view(r)), deposits: deposits.map((r) => this.view(r)), usage: await this.usage(buildingId, facilities) };
  }

  async cancel(buildingId: string, id: string, reason: string | undefined, userId: string, roles: Role[]) {
    const b = await this.prisma.booking.findFirst({ where: { id, buildingId }, include: bookingInclude });
    if (!b) throw new NotFoundException('این رزرو پیدا نشد');
    const mineUnit = (await this.unitsOf(buildingId, userId)).includes(b.unitId);
    const manager = canManage(roles);
    if (!mineUnit && !manager) throw new ForbiddenException('فقط اهل همان واحد یا مدیر می‌تواند لغو کند');
    if (!['PENDING', 'CONFIRMED', 'WAITLIST'].includes(b.status)) throw new ConflictException(`این رزرو «${STATUS_FA[b.status]}» است`);
    if (b.startAt <= new Date()) throw new ConflictException('سانس شروع شده و دیگر لغو نمی‌شود');
    const byManager = manager && !mineUnit;
    if (byManager && (reason?.trim().length ?? 0) < 5) throw new BadRequestException('دلیل لغو را برای ساکن بنویسید');
    // Giving back a confirmed place inside the cancel window counts against the unit, like a no-show.
    const lateCancel = !byManager && b.status === 'CONFIRMED' && b.startAt.getTime() - Date.now() < b.facility.cancelHours * 3600_000;
    const promoted = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, b.facilityId);
      const n = await tx.booking.updateMany({ where: { id, status: b.status }, data: { status: 'CANCELED', lateCancel, reason: reason?.trim() || null } });
      if (!n.count) throw new ConflictException('وضعیت این رزرو همین حالا عوض شد؛ صفحه را تازه کنید');
      await tx.bookingEvent.create({ data: { bookingId: id, actorId: userId, kind: lateCancel ? 'late-cancel' : 'cancel', status: 'CANCELED', note: reason?.trim() || null } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'booking.cancel', targetType: 'Booking', targetId: id, payload: { lateCancel, byManager } });
      return b.status === 'WAITLIST' ? [] : this.promote(tx, b.facilityId, b.startAt, userId);
    });
    if (byManager) {
      const u = await this.prisma.user.findUnique({ where: { id: b.userId }, select: { phone: true } });
      if (u) await this.sms.notify(u.phone, `اُرُسی: رزرو ${b.facility.name} در ${this.when(b.startAt)} از طرف مدیریت لغو شد. ${reason?.trim() ?? ''}`);
      await this.inbox?.toUsers(buildingId, [b.userId], { kind: 'booking', urgent: true, refType: 'booking', refId: id, link: `/booking/b/${id}`, title: `رزرو ${b.facility.name} از طرف مدیریت لغو شد`, body: [this.when(b.startAt), reason?.trim()].filter(Boolean).join(' · ') });
    }
    await this.tellPromoted(promoted, buildingId);
    return this.get(buildingId, id, userId, roles);
  }

  async decide(buildingId: string, id: string, approve: boolean, reason: string | undefined, userId: string, roles: Role[]) {
    if (!canManage(roles)) throw new ForbiddenException('فقط مدیر یا هیئت‌مدیره رزرو را تأیید می‌کند');
    const b = await this.prisma.booking.findFirst({ where: { id, buildingId }, include: bookingInclude });
    if (!b) throw new NotFoundException('این رزرو پیدا نشد');
    if (b.status !== 'PENDING') throw new ConflictException(`این رزرو «${STATUS_FA[b.status]}» است`);
    if (!approve && (reason?.trim().length ?? 0) < 5) throw new BadRequestException('دلیل رد را برای ساکن بنویسید');
    const to: BookingStatus = approve ? 'CONFIRMED' : 'REJECTED';
    const promoted = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, b.facilityId);
      const n = await tx.booking.updateMany({ where: { id, status: 'PENDING' }, data: { status: to, decidedById: userId, decidedAt: new Date(), reason: reason?.trim() || null } });
      if (!n.count) throw new ConflictException('وضعیت این رزرو همین حالا عوض شد؛ صفحه را تازه کنید');
      await tx.bookingEvent.create({ data: { bookingId: id, actorId: userId, kind: approve ? 'approve' : 'reject', status: to, note: reason?.trim() || null } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: approve ? 'booking.approve' : 'booking.reject', targetType: 'Booking', targetId: id });
      return approve ? [] : this.promote(tx, b.facilityId, b.startAt, userId);
    });
    const u = await this.prisma.user.findUnique({ where: { id: b.userId }, select: { phone: true } });
    if (u) await this.sms.notify(u.phone, approve ? `اُرُسی: رزرو ${b.facility.name} برای ${this.when(b.startAt)} تأیید شد.` : `اُرُسی: رزرو ${b.facility.name} برای ${this.when(b.startAt)} تأیید نشد. ${reason?.trim() ?? ''}`);
    await this.inbox?.toUsers(buildingId, [b.userId], {
      kind: 'booking', refType: 'booking', refId: id, link: `/booking/b/${id}`,
      title: approve ? `رزرو ${b.facility.name} تأیید شد` : `رزرو ${b.facility.name} تأیید نشد`,
      body: [this.when(b.startAt), approve ? null : reason?.trim()].filter(Boolean).join(' · '),
    });
    await this.tellPromoted(promoted, buildingId);
    return this.get(buildingId, id, userId, roles);
  }

  /** The desk marks who came. */
  async attend(buildingId: string, id: string, present: boolean, userId: string, roles: Role[]) {
    if (!atDesk(roles)) throw new ForbiddenException('حضور را مدیر یا کارکنان ثبت می‌کنند');
    const b = await this.prisma.booking.findFirst({ where: { id, buildingId } });
    if (!b) throw new NotFoundException('این رزرو پیدا نشد');
    const now = Date.now();
    if (present) {
      if (!['CONFIRMED', 'NO_SHOW'].includes(b.status)) throw new ConflictException(`این رزرو «${STATUS_FA[b.status]}» است`);
      if (now < b.startAt.getTime() - CHECKIN_EARLY_MS) throw new ConflictException('ورود از نیم ساعت پیش از سانس ثبت می‌شود');
    } else {
      if (b.status !== 'CONFIRMED') throw new ConflictException(`این رزرو «${STATUS_FA[b.status]}» است`);
      if (now < b.startAt.getTime() + NO_SHOW_AFTER_MS) throw new ConflictException('غیبت را ۱۵ دقیقه بعد از شروع سانس ثبت کنید');
    }
    const to: BookingStatus = present ? 'ATTENDED' : 'NO_SHOW';
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.booking.updateMany({ where: { id, status: b.status }, data: { status: to, checkedInAt: present ? new Date() : null } });
      if (!n.count) throw new ConflictException('وضعیت این رزرو همین حالا عوض شد؛ صفحه را تازه کنید');
      await tx.bookingEvent.create({ data: { bookingId: id, actorId: userId, kind: present ? 'check-in' : 'no-show', status: to } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: present ? 'booking.check-in' : 'booking.no-show', targetType: 'Booking', targetId: id });
    });
    return this.get(buildingId, id, userId, roles);
  }

  /** After an exclusive use with a deposit: OK releases the deposit; DAMAGE holds it with a note the resident sees. */
  async inspect(buildingId: string, id: string, ok: boolean, note: string | undefined, userId: string, roles: Role[]) {
    if (!atDesk(roles)) throw new ForbiddenException('بازدید را مدیر یا کارکنان ثبت می‌کنند');
    const b = await this.prisma.booking.findFirst({ where: { id, buildingId }, include: bookingInclude });
    if (!b) throw new NotFoundException('این رزرو پیدا نشد');
    if (b.endAt > new Date()) throw new ConflictException('بازدید بعد از پایان سانس ثبت می‌شود');
    if (!['CONFIRMED', 'ATTENDED'].includes(b.status)) throw new ConflictException(`این رزرو «${STATUS_FA[b.status]}» است`);
    if (b.inspection) throw new ConflictException('بازدید این رزرو قبلاً ثبت شده');
    if (!ok && (note?.trim().length ?? 0) < 5) throw new BadRequestException('خسارت را توضیح دهید');
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.booking.updateMany({ where: { id, inspection: null }, data: { inspection: ok ? 'OK' : 'DAMAGE', inspectionNote: note?.trim() || null } });
      if (!n.count) throw new ConflictException('بازدید این رزرو قبلاً ثبت شده');
      await tx.bookingEvent.create({ data: { bookingId: id, actorId: userId, kind: ok ? 'inspect-ok' : 'inspect-damage', note: note?.trim() || null } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'booking.inspect', targetType: 'Booking', targetId: id, payload: { ok } });
    });
    const u = await this.prisma.user.findUnique({ where: { id: b.userId }, select: { phone: true } });
    if (u && b.depositRial.gt(0))
      await this.sms.notify(u.phone, ok ? `اُرُسی: ${b.facility.name} سالم تحویل شد و ودیعه قابل برگشت است.` : `اُرُسی: در بازدید ${b.facility.name} خسارت ثبت شد: ${note?.trim()}`);
    return this.get(buildingId, id, userId, roles);
  }

  // ---------- upkeep ----------

  /**
   * Run on read (no scheduler): waitlists and approvals for sessions that have started are closed,
   * and where the desk checks people in, confirmed sessions nobody checked in to become no-shows.
   */
  async sweep(buildingId: string) {
    const now = new Date();
    const stale = await this.prisma.booking.findFirst({
      where: { buildingId, OR: [{ status: { in: ['WAITLIST', 'PENDING'] }, startAt: { lte: now } }, { status: 'CONFIRMED', endAt: { lte: now }, facility: { checkIn: true } }] },
      select: { id: true },
    });
    if (!stale) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:booking-sweep:' + buildingId}, 0))::text AS locked`;
      const rows = await tx.booking.findMany({
        where: { buildingId, OR: [{ status: { in: ['WAITLIST', 'PENDING'] }, startAt: { lte: now } }, { status: 'CONFIRMED', endAt: { lte: now }, facility: { checkIn: true } }] },
        select: { id: true, status: true },
      });
      for (const r of rows) {
        const to: BookingStatus = r.status === 'CONFIRMED' ? 'NO_SHOW' : 'CANCELED';
        const n = await tx.booking.updateMany({ where: { id: r.id, status: r.status }, data: { status: to, ...(to === 'CANCELED' ? { reason: r.status === 'PENDING' ? 'پیش از سانس تأیید نشد' : 'جایی باز نشد' } : {}) } });
        if (n.count) await tx.bookingEvent.create({ data: { bookingId: r.id, kind: to === 'NO_SHOW' ? 'auto-no-show' : 'expired', status: to } });
      }
    });
  }

  // ---------- internals ----------

  /** Fill freed places from the waitlist, first come first served, skipping any that no longer fit. */
  private async promote(tx: Tx, facilityId: string, startAt: Date, actorId: string) {
    const f = await tx.facility.findUniqueOrThrow({ where: { id: facilityId } });
    const rows = await tx.booking.findMany({ where: { facilityId, startAt, status: { in: [...HOLDING, 'WAITLIST'] } }, orderBy: { createdAt: 'asc' } });
    const holding = rows.filter((b) => HOLDING.includes(b.status));
    const held = { people: holding.reduce((a, b) => a + b.people, 0), bookings: holding.length };
    const out: { userId: string; facility: string; startAt: Date; status: BookingStatus }[] = [];
    for (const w of rows.filter((b) => b.status === 'WAITLIST')) {
      if (!fits(f.mode, f.capacity, held, w.people)) continue;
      const to: BookingStatus = f.needsApproval ? 'PENDING' : 'CONFIRMED';
      await tx.booking.update({ where: { id: w.id }, data: { status: to } });
      await tx.bookingEvent.create({ data: { bookingId: w.id, actorId, kind: 'promoted', status: to } });
      held.people += w.people;
      held.bookings += 1;
      out.push({ userId: w.userId, facility: f.name, startAt, status: to });
    }
    return out;
  }

  private async tellPromoted(list: { userId: string; facility: string; startAt: Date; status: BookingStatus }[], buildingId?: string) {
    for (const p of list) {
      if (buildingId) await this.inbox?.toUsers(buildingId, [p.userId], { kind: 'booking', link: '/booking', title: `جا باز شد: ${p.facility}`, body: `${this.when(p.startAt)} · ${p.status === 'CONFIRMED' ? 'برای شما قطعی شد' : 'منتظر تأیید مدیر'}` });
      const u = await this.prisma.user.findUnique({ where: { id: p.userId }, select: { phone: true } });
      if (u) await this.sms.notify(u.phone, `اُرُسی: جا باز شد! ${p.facility} برای ${this.when(p.startAt)} ${p.status === 'CONFIRMED' ? 'برای شما قطعی شد' : 'رزرو شد و منتظر تأیید مدیر است'}.`);
    }
  }

  /** 30-day usage per facility: share of seats (or sessions) taken, and the no-show rate. */
  private async usage(buildingId: string, facilities: { id: string; name: string; mode: BookingMode; capacity: number; slotMinutes: number; hours: unknown }[]) {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * DAY);
    const rows = await this.prisma.booking.findMany({ where: { buildingId, startAt: { gte: from, lt: to }, status: { in: ['CONFIRMED', 'ATTENDED', 'NO_SHOW'] } }, select: { facilityId: true, people: true, status: true } });
    return facilities.map((f) => {
      let slots = 0;
      for (let t = from.getTime(); t < to.getTime(); t += DAY) slots += slotsOn(tehranDate(new Date(t)), f.hours as HoursWindow[], f.slotMinutes).filter((s) => s.startAt >= from && s.startAt < to).length;
      const mine = rows.filter((r) => r.facilityId === f.id);
      const seats = f.mode === 'EXCLUSIVE' ? slots : slots * f.capacity;
      const taken = f.mode === 'EXCLUSIVE' ? mine.length : mine.reduce((a, r) => a + r.people, 0);
      const noShow = mine.filter((r) => r.status === 'NO_SHOW').length;
      return { facilityId: f.id, name: f.name, bookings: mine.length, usePct: seats ? Math.round((100 * taken) / seats) : 0, noShowPct: mine.length ? Math.round((100 * noShow) / mine.length) : 0 };
    });
  }

  private async lock(tx: Tx, facilityId: string) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:booking:' + facilityId}, 0))::text AS locked`;
  }

  private async unitsOf(buildingId: string, userId: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, unitId: { not: null }, role: { in: RESIDENT_ROLES } }, select: { unitId: true } });
    return [...new Set(ms.map((m) => m.unitId!))];
  }

  private async bookingUnit(buildingId: string, userId: string, _roles: Role[], unitId?: string) {
    const units = await this.unitsOf(buildingId, userId);
    if (!units.length) throw new ForbiddenException('رزرو برای ساکنان واحدهاست');
    if (unitId) {
      if (!units.includes(unitId)) throw new ForbiddenException('این واحد مال شما نیست');
      return unitId;
    }
    if (units.length > 1) throw new BadRequestException('واحد را انتخاب کنید');
    return units[0];
  }

  private abilities(b: BookingRow, userId: string, roles: Role[], mineUnit: boolean) {
    const now = Date.now();
    const live = ['PENDING', 'CONFIRMED', 'WAITLIST'].includes(b.status) && b.startAt.getTime() > now;
    return {
      cancel: live && (mineUnit || canManage(roles)),
      lateCancel: live && mineUnit && b.status === 'CONFIRMED' && b.startAt.getTime() - now < b.facility.cancelHours * 3600_000,
      decide: canManage(roles) && b.status === 'PENDING',
      checkIn: atDesk(roles) && ['CONFIRMED', 'NO_SHOW'].includes(b.status) && now >= b.startAt.getTime() - CHECKIN_EARLY_MS,
      noShow: atDesk(roles) && b.status === 'CONFIRMED' && now >= b.startAt.getTime() + NO_SHOW_AFTER_MS,
      inspect: atDesk(roles) && !b.inspection && b.endAt.getTime() <= now && ['CONFIRMED', 'ATTENDED'].includes(b.status),
      self: b.userId === userId,
    };
  }

  private view(b: BookingRow) {
    return {
      id: b.id,
      facility: b.facility,
      unit: b.unit,
      user: b.user,
      startAt: b.startAt,
      endAt: b.endAt,
      people: b.people,
      audience: b.audience,
      audienceFa: AUDIENCE_FA[b.audience as keyof typeof AUDIENCE_FA] ?? b.audience,
      status: b.status,
      feeRial: rialToString(b.feeRial),
      depositRial: rialToString(b.depositRial),
      note: b.note,
      reason: b.reason,
      lateCancel: b.lateCancel,
      checkedInAt: b.checkedInAt,
      inspection: b.inspection,
      inspectionNote: b.inspectionNote,
      createdAt: b.createdAt,
    };
  }

  private facilityView(f: Prisma.FacilityGetPayload<object>) {
    return { ...f, feeRial: rialToString(f.feeRial), depositRial: rialToString(f.depositRial), hours: f.hours as unknown as HoursWindow[] };
  }

  private asInput(f: Prisma.FacilityGetPayload<object>): FacilityInput {
    return { ...f, feeRial: rialToString(f.feeRial), depositRial: rialToString(f.depositRial) };
  }

  private facilityData(input: FacilityInput) {
    const hours = checkHours(input.hours);
    if (typeof hours === 'string') throw new BadRequestException(hours);
    const int = (v: number | undefined, lo: number, hi: number, d: number, label: string) => {
      const n = v ?? d;
      if (!Number.isInteger(n) || n < lo || n > hi) throw new BadRequestException(`${label} باید بین ${faDigits(lo)} و ${faDigits(hi)} باشد`);
      return n;
    };
    const slotMinutes = int(input.slotMinutes, 15, 720, 60, 'طول سانس (دقیقه)');
    const money = (v: string | undefined, label: string) => {
      try {
        const r = parseRial(v ?? '0');
        if (r < 0n) throw new RangeError();
        return r.toString();
      } catch {
        throw new BadRequestException(`${label} نامعتبر است`);
      }
    };
    const name = input.name?.trim();
    if (!name || name.length < 2 || name.length > 60) throw new BadRequestException('نام فضا را بنویسید');
    return {
      name,
      kind: input.kind,
      mode: input.mode,
      capacity: int(input.capacity, 1, 500, 1, 'ظرفیت'),
      slotMinutes,
      hours: hours as unknown as Prisma.InputJsonValue,
      advanceDays: int(input.advanceDays, 1, 90, 7, 'رزرو از چند روز قبل'),
      cancelHours: int(input.cancelHours, 0, 168, 12, 'مهلت لغو (ساعت)'),
      weeklyCap: int(input.weeklyCap, 0, 50, 0, 'سهم هفتگی'),
      maxGuests: int(input.maxGuests, 0, 200, 0, 'مهمان'),
      feeRial: money(input.feeRial, 'هزینه'),
      depositRial: money(input.depositRial, 'ودیعه'),
      needsApproval: !!input.needsApproval,
      debtGate: !!input.debtGate,
      checkIn: !!input.checkIn,
      strikeLimit: int(input.strikeLimit, 0, 20, 3, 'سقف غیبت'),
      rules: input.rules?.trim() ? input.rules.trim().slice(0, 4000) : null,
      active: input.active ?? true,
    };
  }

  private when(t: Date) {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(t);
  }
  private dateFa(t: Date) {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long' }).format(t);
  }
}
