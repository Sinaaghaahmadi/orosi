/**
 * «پارکینگ» against PostgreSQL (skipped without DATABASE_URL): cars by plate, guest spaces by the hour without
 * double booking, the desk's plate lookup, and «your car is blocking» told to the right unit only.
 */
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { ParkingService } from '../parking/parking.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const H = 3600_000;
const at = (hoursFromNow: number) => new Date(Math.ceil(Date.now() / H) * H + hoursFromNow * H).toISOString();

describe.skipIf(!run)('parking against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let parking: ParkingService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    inbox = new InboxService(prisma, sms);
    parking = new ParkingService(prisma, new AuditService(prisma), inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup(guestSpots = 2) {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `pk-${t}`, name: `برج آزمون ${t}` } });
    const [u1, u2] = await Promise.all(['101', '102'].map((number) => prisma.unit.create({ data: { buildingId: b.id, number, floor: 1, areaM2: '100' } })));
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    const r = { b, u1, u2, owner1: await person('OWNER', u1.id), tenant1: await person('TENANT', u1.id), owner2: await person('OWNER', u2.id), manager: await person('MANAGER'), lobby: await person('LOBBY') };
    await parking.addSpots(b.id, { codes: ['P-1', 'P-2'], kind: 'UNIT', level: '-1' }, r.manager.id, r.manager.roles);
    if (guestSpots) await parking.addSpots(b.id, { codes: Array.from({ length: guestSpots }, (_, i) => `G-${i + 1}`), kind: 'GUEST', level: '-1' }, r.manager.id, r.manager.roles);
    return r;
  }

  it('a resident registers a car once, however the plate is typed; the desk finds its unit', async () => {
    const { b, u1, owner1, owner2, manager, lobby } = await setup();
    await expect(parking.addSpots(b.id, { codes: ['X'], kind: 'UNIT' }, owner1.id, owner1.roles)).rejects.toBeInstanceOf(ForbiddenException);
    const spot = (await parking.spots(b.id, lobby.roles)).find((s) => s.code === 'P-1')!;
    await parking.updateSpot(b.id, spot.id, { unitId: u1.id }, manager.id, manager.roles);
    const v = await parking.addVehicle(b.id, { plate: '۱۲ ب ۳۴۵ ایران ۶۷', label: 'پراید سفید' }, owner1.id, owner1.roles);
    expect(v.plate).toBe('12ب345-67');
    await expect(parking.addVehicle(b.id, { plate: '12-ب-345-67' }, owner2.id, owner2.roles)).rejects.toBeInstanceOf(ConflictException);
    await expect(parking.addVehicle(b.id, { plate: '12 X 345 67' }, owner2.id, owner2.roles)).rejects.toBeInstanceOf(BadRequestException);
    expect(await parking.lookup(b.id, '12ب34567', lobby.roles)).toMatchObject({ kind: 'resident', unit: '101', label: 'پراید سفید', spots: ['P-1'] });
    await expect(parking.lookup(b.id, '12ب34567', owner2.roles)).rejects.toBeInstanceOf(ForbiddenException);
    const mine = await parking.mine(b.id, owner1.id);
    expect(mine.units[0]).toMatchObject({ number: '101', spots: [{ code: 'P-1' }], vehicles: [{ plate: '12ب345-67' }] });
    await expect(parking.removeVehicle(b.id, v.id, owner2.id, owner2.roles)).rejects.toBeInstanceOf(ForbiddenException);
    await parking.removeVehicle(b.id, v.id, owner1.id, owner1.roles);
  });

  it('guest spaces: picked automatically, never double booked, capped per unit; the lobby hears', async () => {
    const { b, owner1, tenant1, owner2, lobby } = await setup(1);
    const h1 = await parking.hold(b.id, { startsAt: at(2), hours: 3, guestName: 'آقای کریمی', plate: '22 ی 456 78' }, owner1.id, owner1.roles);
    expect(h1).toMatchObject({ spot: 'G-1', unit: '101', plate: '22ی456-78' });
    expect((await inbox.list(b.id, lobby.id)).items[0].title).toContain('جای مهمان G-1');
    await expect(parking.hold(b.id, { startsAt: at(4), hours: 2 }, owner2.id, owner2.roles)).rejects.toBeInstanceOf(ConflictException);
    const h2 = await parking.hold(b.id, { startsAt: at(5), hours: 2 }, owner2.id, owner2.roles);
    expect(h2.spot).toBe('G-1');
    // residents see when it is taken, not by whom; the desk sees everything
    const day = new Date(h1.startsAt.getTime() + 3.5 * H).toISOString().slice(0, 10);
    const pub = await parking.guestDay(b.id, day, owner2.roles);
    expect(pub[0].holds[0]).not.toHaveProperty('unit');
    expect((await parking.guestDay(b.id, day, lobby.roles))[0].holds.some((h) => 'unit' in h)).toBe(true);
    await parking.hold(b.id, { startsAt: at(30), hours: 1 }, tenant1.id, tenant1.roles);
    await expect(parking.hold(b.id, { startsAt: at(40), hours: 1 }, owner1.id, owner1.roles)).rejects.toThrow(/۲ نوبت/);
    await expect(parking.hold(b.id, { startsAt: at(24 * 9), hours: 1 }, owner2.id, owner2.roles)).rejects.toBeInstanceOf(BadRequestException);
    await expect(parking.cancelHold(b.id, h1.id, owner2.id, owner2.roles)).rejects.toBeInstanceOf(ForbiddenException);
    await parking.cancelHold(b.id, h1.id, tenant1.id, tenant1.roles);
    await expect(parking.cancelHold(b.id, h1.id, owner1.id, owner1.roles)).rejects.toBeInstanceOf(ConflictException);
    expect((await parking.hold(b.id, { startsAt: at(2), hours: 1 }, owner2.id, owner2.roles)).spot).toBe('G-1');
    // a cancelled guest's plate is no longer known at the desk
    expect(await parking.lookup(b.id, '22ی45678', lobby.roles)).toMatchObject({ kind: 'unknown' });
    // the desk can hold a space for any unit, past the cap, and then finds the guest by plate
    const { u2 } = await prisma.unit.findFirstOrThrow({ where: { buildingId: b.id, number: '102' } }).then((u) => ({ u2: u }));
    await parking.hold(b.id, { unitId: u2.id, startsAt: at(0), hours: 1, guestName: 'پیک', plate: '44 د 222 10' }, lobby.id, lobby.roles);
    expect(await parking.lookup(b.id, '44د22210', lobby.roles)).toMatchObject({ kind: 'guest', unit: '102', guestName: 'پیک', spot: 'G-1' });
  });

  it('«your car is blocking» reaches the car\'s unit by text, not the reporter\'s; unknown plates go to the desk', async () => {
    const { b, owner1, tenant1, owner2, lobby } = await setup();
    await parking.addVehicle(b.id, { plate: '33 الف 111 44' }, tenant1.id, tenant1.roles);
    sent.length = 0;
    const a = await parking.alert(b.id, { plate: '33الف11144', note: 'جلوی درِ P-2' }, owner2.id);
    expect(a).toEqual({ id: a.id, told: 'unit' });
    const n = (await inbox.list(b.id, owner1.id)).items[0];
    expect(n).toMatchObject({ kind: 'parking', urgent: true });
    expect(n.title).toContain('راه یک خودرو را بسته');
    expect(sent.some((s) => s.startsWith(tenant1.phone))).toBe(true);
    expect(sent.some((s) => s.startsWith(owner2.phone))).toBe(false);
    await expect(parking.answerAlert(b.id, a.id, owner2.id)).rejects.toBeInstanceOf(ForbiddenException);
    await parking.answerAlert(b.id, a.id, tenant1.id);
    expect((await inbox.list(b.id, owner2.id)).items[0].title).toBe('صاحب خودرو در راه است');
    expect((await parking.mine(b.id, owner2.id)).sent[0]).toMatchObject({ found: true, answer: 'COMING' });
    const u = await parking.alert(b.id, { plate: '99 ج 999 11' }, owner2.id);
    expect(u.told).toBe('desk');
    expect((await inbox.list(b.id, lobby.id)).items[0].title).toContain('در ساختمان ثبت نیست');
    await parking.alert(b.id, { plate: '99 ج 999 11' }, owner2.id);
    // three in an hour is the most one person sends
    await expect(parking.alert(b.id, { plate: '99 ج 999 11' }, owner2.id)).rejects.toBeInstanceOf(ConflictException);
  });
});
