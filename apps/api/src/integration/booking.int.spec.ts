/**
 * «تالار» against PostgreSQL (skipped without DATABASE_URL). Each test builds its own building.
 */
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { BookingService } from '../booking/booking.service.js';
import { tehranDate, tehranInstant } from '../booking/policy.js';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const DAY = 86_400_000;
const H = 3600_000;
const allWeek = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, from: '00:00', to: '24:00', audience: 'ALL' }));
/** 10:00 Tehran, `days` from today */
/** the Tehran hour after next: always inside a 12-hour cancel window */
const soon = () => new Date((Math.ceil((Date.now() + 210 * 60_000) / 3600_000) + 1) * 3600_000 - 210 * 60_000);
const at = (days: number, hour = 10) => tehranInstant(tehranDate(new Date(Date.now() + days * DAY)), hour * 60);

describe.skipIf(!run)('facility booking against PostgreSQL', () => {
  let prisma: PrismaService;
  let svc: BookingService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    svc = new BookingService(prisma, new AuditService(prisma), sms);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `bk-${t}`, name: `برج آزمون ${t}` } });
    const units = await Promise.all([1, 2, 3].map((n) => prisma.unit.create({ data: { buildingId: b.id, number: `10${n}`, floor: 1, areaM2: '100' } })));
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    const r = {
      b,
      units,
      a: await person('OWNER', units[0].id),
      c: await person('TENANT', units[1].id),
      d: await person('OWNER', units[2].id),
      manager: await person('MANAGER'),
      staff: await person('STAFF'),
    };
    const pool = await svc.createFacility(b.id, { name: 'استخر', kind: 'POOL', mode: 'SHARED', capacity: 4, slotMinutes: 60, hours: allWeek, maxGuests: 2, advanceDays: 7 }, r.manager.id, r.manager.roles);
    const hall = await svc.createFacility(
      b.id,
      { name: 'سالن اجتماعات', kind: 'HALL', mode: 'EXCLUSIVE', capacity: 40, slotMinutes: 240, hours: allWeek, maxGuests: 39, needsApproval: true, depositRial: '50000000', rules: 'تا ساعت ۲۲ تحویل شود.' },
      r.manager.id,
      r.manager.roles,
    );
    return { ...r, pool, hall };
  }

  it('fills a shared session by people, queues the rest, and promotes on cancel', async () => {
    const { b, a, c, d, pool } = await setup();
    const s = at(1).toISOString();
    const first = await svc.book(b.id, pool.id, { startAt: s, people: 3 }, a.id, a.roles);
    expect(first.status).toBe('CONFIRMED');
    await expect(svc.book(b.id, pool.id, { startAt: s, people: 2 }, c.id, c.roles)).rejects.toBeInstanceOf(ConflictException);
    const queued = await svc.book(b.id, pool.id, { startAt: s, people: 2, waitlist: true }, c.id, c.roles);
    expect(queued.status).toBe('WAITLIST');
    expect(queued.waitPos).toBe(1);
    const small = await svc.book(b.id, pool.id, { startAt: s, people: 1 }, d.id, d.roles);
    expect(small.status).toBe('CONFIRMED');

    const view = await svc.day(b.id, pool.id, tehranDate(at(1)), c.id, c.roles);
    const slot = view.slots.find((x) => new Date(x.startAt).toISOString() === s)!;
    expect(slot).toMatchObject({ people: 4, left: 0, full: true, waitlist: 1, mine: { status: 'WAITLIST' } });
    expect('units' in slot).toBe(false);

    sent.length = 0;
    await svc.cancel(b.id, first.id, undefined, a.id, a.roles);
    expect((await svc.get(b.id, queued.id, c.id, c.roles)).status).toBe('CONFIRMED');
    expect(sent.some((m) => m.startsWith(c.phone) && m.includes('جا باز شد'))).toBe(true);
  });

  it('an exclusive hall needs approval, and a rejection hands the slot to the next in line', async () => {
    const { b, a, c, manager, hall } = await setup();
    const s = at(2, 16).toISOString();
    await expect(svc.book(b.id, hall.id, { startAt: s, people: 20 }, a.id, a.roles)).rejects.toBeInstanceOf(BadRequestException);
    const mine = await svc.book(b.id, hall.id, { startAt: s, people: 20, acceptRules: 1 }, a.id, a.roles);
    expect(mine).toMatchObject({ status: 'PENDING', depositRial: '50000000' });
    const next = await svc.book(b.id, hall.id, { startAt: s, people: 10, acceptRules: 1, waitlist: true }, c.id, c.roles);
    expect(next.status).toBe('WAITLIST');
    await expect(svc.decide(b.id, mine.id, false, 'کم', manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
    await svc.decide(b.id, mine.id, false, 'آن روز مراسم ساختمان است', manager.id, manager.roles);
    expect((await svc.get(b.id, next.id, c.id, c.roles)).status).toBe('PENDING');
    expect((await svc.decide(b.id, next.id, true, undefined, manager.id, manager.roles)).status).toBe('CONFIRMED');

    // changed rules must be accepted again
    await svc.updateFacility(b.id, hall.id, { rules: 'تا ساعت ۲۱ تحویل شود.' }, manager.id, manager.roles);
    await expect(svc.book(b.id, hall.id, { startAt: at(3, 16).toISOString(), acceptRules: 1 }, a.id, a.roles)).rejects.toBeInstanceOf(BadRequestException);
    expect((await svc.book(b.id, hall.id, { startAt: at(3, 16).toISOString(), acceptRules: 2 }, a.id, a.roles)).status).toBe('PENDING');
  });

  it('enforces schedule, window, guests, one place per unit and the weekly share', async () => {
    const { b, a, manager, pool } = await setup();
    await expect(svc.book(b.id, pool.id, { startAt: new Date(at(1).getTime() + 30 * 60_000).toISOString() }, a.id, a.roles)).rejects.toThrow('برنامه');
    await expect(svc.book(b.id, pool.id, { startAt: at(-1).toISOString() }, a.id, a.roles)).rejects.toThrow('گذشته');
    await expect(svc.book(b.id, pool.id, { startAt: at(9).toISOString() }, a.id, a.roles)).rejects.toThrow('۷ روز');
    await expect(svc.book(b.id, pool.id, { startAt: at(1).toISOString(), people: 4 }, a.id, a.roles)).rejects.toThrow('مهمان');
    await svc.book(b.id, pool.id, { startAt: at(1).toISOString() }, a.id, a.roles);
    await expect(svc.book(b.id, pool.id, { startAt: at(1).toISOString() }, a.id, a.roles)).rejects.toThrow('رزرو دارد');
    await expect(svc.book(b.id, pool.id, { startAt: at(1).toISOString() }, manager.id, manager.roles)).rejects.toBeInstanceOf(ForbiddenException);

    await svc.updateFacility(b.id, pool.id, { weeklyCap: 1 }, manager.id, manager.roles);
    // a second session in the same Saturday-based week is over the share; next week is fine
    const sameWeek = await (async () => {
      for (let h = 11; h < 23; h++) {
        const t = at(1, h);
        if (t.getTime() > Date.now()) return t;
      }
      return at(1, 23);
    })();
    await expect(svc.book(b.id, pool.id, { startAt: sameWeek.toISOString() }, a.id, a.roles)).rejects.toThrow('سهم هفتگی');
  });

  it('a unit with a past-due statement cannot book where the debt gate is on', async () => {
    const { b, a, c, manager, pool, units } = await setup();
    await svc.updateFacility(b.id, pool.id, { debtGate: true }, manager.id, manager.roles);
    const period = await prisma.fiscalPeriod.create({ data: { buildingId: b.id, year: 1405, month: 8 } });
    await prisma.statement.create({ data: { buildingId: b.id, periodId: period.id, unitId: units[0].id, amountRial: '1000', dueDate: new Date(Date.now() - DAY), status: 'DUE', lines: [], hash: 'x' } });
    await expect(svc.book(b.id, pool.id, { startAt: at(1).toISOString() }, a.id, a.roles)).rejects.toThrow('تسویه');
    expect((await svc.book(b.id, pool.id, { startAt: at(1).toISOString() }, c.id, c.roles)).status).toBe('CONFIRMED');
  });

  it('no-shows and late cancels pause booking after the strike limit', async () => {
    const { b, a, pool, units } = await setup();
    const late = await svc.book(b.id, pool.id, { startAt: soon().toISOString() }, a.id, a.roles);
    const canceled = await svc.cancel(b.id, late.id, undefined, a.id, a.roles);
    expect(canceled.lateCancel).toBe(true);
    for (const d of [3, 5])
      await prisma.booking.create({ data: { buildingId: b.id, facilityId: pool.id, unitId: units[0].id, userId: a.id, startAt: at(-d), endAt: new Date(at(-d).getTime() + H), status: 'NO_SHOW', rulesVersion: 1 } });
    await expect(svc.book(b.id, pool.id, { startAt: at(2).toISOString() }, a.id, a.roles)).rejects.toThrow('غیبت');
  });

  it('closing a facility cancels the bookings inside it and blocks new ones', async () => {
    const { b, a, c, manager, pool } = await setup();
    const x = await svc.book(b.id, pool.id, { startAt: at(2).toISOString() }, a.id, a.roles);
    const y = await svc.book(b.id, pool.id, { startAt: at(4).toISOString() }, a.id, a.roles);
    sent.length = 0;
    const r = await svc.addClosure(b.id, pool.id, { startAt: at(2, 0).toISOString(), endAt: at(3, 0).toISOString(), reason: 'تعویض آب استخر' }, manager.id, manager.roles);
    expect(r.canceled).toBe(1);
    expect((await svc.get(b.id, x.id, a.id, a.roles)).status).toBe('CANCELED');
    expect((await svc.get(b.id, y.id, a.id, a.roles)).status).toBe('CONFIRMED');
    expect(sent.some((m) => m.includes('تعویض آب استخر'))).toBe(true);
    await expect(svc.book(b.id, pool.id, { startAt: at(2, 12).toISOString() }, c.id, c.roles)).rejects.toThrow('بسته');
    const day = await svc.day(b.id, pool.id, tehranDate(at(2)), c.id, c.roles);
    expect(day.slots.every((s) => s.closed === 'تعویض آب استخر')).toBe(true);
  });

  it('two units racing for one hall slot: exactly one wins', async () => {
    const { b, a, c, manager, hall } = await setup();
    await svc.updateFacility(b.id, hall.id, { needsApproval: false }, manager.id, manager.roles);
    const s = at(3, 12).toISOString();
    const res = await Promise.allSettled([a, c].map((p) => svc.book(b.id, hall.id, { startAt: s, acceptRules: 1 }, p.id, p.roles)));
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(res.filter((r) => r.status === 'rejected' && r.reason instanceof ConflictException)).toHaveLength(1);
  });

  it('the desk checks people in, the sweep marks no-shows, and the deposit waits for an inspection', async () => {
    const { b, a, c, staff, manager, pool, hall, units } = await setup();
    await svc.updateFacility(b.id, pool.id, { checkIn: true }, manager.id, manager.roles);
    const mk = (facilityId: string, unitId: string, userId: string, startAt: Date, status: 'CONFIRMED' | 'WAITLIST', depositRial = '0') =>
      prisma.booking.create({ data: { buildingId: b.id, facilityId, unitId, userId, startAt, endAt: new Date(startAt.getTime() + H), status, rulesVersion: 1, depositRial } });
    const came = await mk(pool.id, units[0].id, a.id, new Date(Date.now() - 20 * 60_000), 'CONFIRMED');
    const gone = await mk(pool.id, units[1].id, c.id, new Date(Date.now() - 3 * H), 'CONFIRMED');
    const queued = await mk(pool.id, units[2].id, c.id, new Date(Date.now() - 3 * H), 'WAITLIST');
    const party = await mk(hall.id, units[0].id, a.id, new Date(Date.now() - 5 * H), 'CONFIRMED', '50000000');

    await expect(svc.attend(b.id, came.id, true, a.id, a.roles)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await svc.attend(b.id, came.id, true, staff.id, staff.roles)).status).toBe('ATTENDED');
    const desk = await svc.desk(b.id, staff.roles);
    expect((await svc.get(b.id, gone.id, staff.id, staff.roles)).status).toBe('NO_SHOW');
    expect((await svc.get(b.id, queued.id, staff.id, staff.roles)).status).toBe('CANCELED');
    expect(desk.deposits.map((d) => d.id)).toEqual([party.id]);
    expect(desk.usage.find((u) => u.facilityId === pool.id)!.bookings).toBeGreaterThanOrEqual(2);

    await expect(svc.inspect(b.id, party.id, false, 'بد', staff.id, staff.roles)).rejects.toBeInstanceOf(BadRequestException);
    const done = await svc.inspect(b.id, party.id, false, 'یک صندلی شکسته', staff.id, staff.roles);
    expect(done).toMatchObject({ inspection: 'DAMAGE', inspectionNote: 'یک صندلی شکسته' });
    await expect(svc.inspect(b.id, party.id, true, undefined, staff.id, staff.roles)).rejects.toBeInstanceOf(ConflictException);
    expect((await svc.get(b.id, party.id, a.id, a.roles)).events.at(-1)?.kind).toBe('inspect-damage');

    const ev = await prisma.bookingEvent.findFirstOrThrow({ where: { bookingId: party.id } });
    await expect(prisma.bookingEvent.update({ where: { id: ev.id }, data: { note: 'x' } })).rejects.toThrow();
  });

  it('a resident sees only their own bookings', async () => {
    const { b, a, c, pool } = await setup();
    const x = await svc.book(b.id, pool.id, { startAt: at(1).toISOString() }, a.id, a.roles);
    await expect(svc.get(b.id, x.id, c.id, c.roles)).rejects.toThrow('پیدا نشد');
    expect((await svc.mine(b.id, a.id)).map((m) => m.id)).toEqual([x.id]);
    expect(await svc.mine(b.id, c.id)).toEqual([]);
  });
});
