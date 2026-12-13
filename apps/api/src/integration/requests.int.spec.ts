/**
 * Service requests against PostgreSQL (skipped without DATABASE_URL, like qa-fixes.int.spec.ts).
 * Each test builds its own building.
 */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RequestsService } from '../requests/requests.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const DAY = 86_400_000;

describe.skipIf(!run)('service requests against PostgreSQL', () => {
  let prisma: PrismaService;
  let svc: RequestsService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    svc = new RequestsService(prisma, new AuditService(prisma), sms);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `rq-${t}`, name: `برج آزمون ${t}` } });
    const [u1, u2] = await Promise.all([
      prisma.unit.create({ data: { buildingId: b.id, number: '101', floor: 1, areaM2: '100' } }),
      prisma.unit.create({ data: { buildingId: b.id, number: '102', floor: 1, areaM2: '120' } }),
    ]);
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    return {
      b,
      u1,
      u2,
      owner1: await person('OWNER', u1.id),
      tenant2: await person('TENANT', u2.id),
      manager: await person('MANAGER'),
      staff: await person('STAFF'),
    };
  }

  const leak = { kind: 'REPAIR' as const, category: 'plumbing', scope: 'UNIT' as const, title: 'چکه‌ی شیر آشپزخانه' };
  const lobby = { kind: 'CLEANING' as const, category: 'common', scope: 'COMMON' as const, location: 'لابی', title: 'کف لابی گلی است' };

  it('a unit request is private to its unit and staff; a common one is seen by all, without the name', async () => {
    const { b, owner1, tenant2, manager } = await setup();
    const a = (await svc.create(b.id, leak, owner1.id, owner1.roles)).request!;
    expect(a.number).toBe(1001);
    expect(a.dueAt.getTime() - a.createdAt.getTime()).toBe(72 * 3600_000);
    await expect(svc.get(b.id, a.id, tenant2.id, tenant2.roles)).rejects.toBeInstanceOf(NotFoundException);
    expect((await svc.get(b.id, a.id, manager.id, manager.roles)).requester?.id).toBe(owner1.id);

    const c = (await svc.create(b.id, lobby, owner1.id, owner1.roles)).request!;
    const seen = await svc.get(b.id, c.id, tenant2.id, tenant2.roles);
    expect(seen.requester).toBeNull();
    expect(seen.events[0].actor).toBeNull();
    expect((await svc.list(b.id, tenant2.id, tenant2.roles)).map((r) => r.id)).toEqual([c.id]);
  });

  it('a resident cannot file for a unit that is not theirs', async () => {
    const { b, u1, tenant2 } = await setup();
    await expect(svc.create(b.id, { ...leak, unitId: u1.id }, tenant2.id, tenant2.roles)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('the same common-area problem is offered to follow instead of being filed twice', async () => {
    const { b, owner1, tenant2 } = await setup();
    const first = (await svc.create(b.id, lobby, owner1.id, owner1.roles)).request!;
    const again = await svc.create(b.id, { ...lobby, location: ' لابی ', title: 'لابی کثیف' }, tenant2.id, tenant2.roles);
    expect(again.duplicateOf?.id).toBe(first.id);
    const followed = await svc.follow(b.id, first.id, tenant2.id, tenant2.roles);
    expect(followed.followers).toBe(1);
    expect(followed.followed).toBe(true);
    const forced = await svc.create(b.id, { ...lobby, force: true }, tenant2.id, tenant2.roles);
    expect(forced.request?.number).toBe(first.number + 1);
  });

  it('assign → done → the requester confirms with a rating; followers hear about it', async () => {
    const { b, owner1, tenant2, manager, staff } = await setup();
    const r = (await svc.create(b.id, lobby, owner1.id, owner1.roles)).request!;
    await svc.follow(b.id, r.id, tenant2.id, tenant2.roles);
    sent.length = 0;
    await svc.assign(b.id, r.id, { assigneeId: staff.id, note: 'امروز عصر' }, manager.id, manager.roles);
    expect(sent.some((s) => s.startsWith(staff.phone))).toBe(true);
    expect(sent.some((s) => s.startsWith(tenant2.phone))).toBe(true);

    // staff cannot cancel, but can finish their own work
    await expect(svc.move(b.id, r.id, 'CANCELED', 'اشتباه', staff.id, staff.roles)).rejects.toBeInstanceOf(ForbiddenException);
    const done = await svc.move(b.id, r.id, 'DONE', 'شسته شد', staff.id, staff.roles);
    expect(done.status).toBe('DONE');
    // the manager cannot close it for the resident
    await expect(svc.close(b.id, r.id, 5, undefined, manager.id, manager.roles)).rejects.toBeInstanceOf(ForbiddenException);
    const closed = await svc.close(b.id, r.id, 4, 'تمیز شد', owner1.id, owner1.roles);
    expect(closed.status).toBe('CLOSED');
    expect(closed.rating).toBe(4);
    expect(closed.events.map((e) => e.kind)).toEqual(['created', 'follow', 'assign', 'status', 'rate']);
  });

  it('"still broken" reopens within the window and restarts the clock', async () => {
    const { b, owner1, manager } = await setup();
    const r = (await svc.create(b.id, leak, owner1.id, owner1.roles)).request!;
    await svc.move(b.id, r.id, 'DONE', undefined, manager.id, manager.roles);
    const back = await svc.reopen(b.id, r.id, 'هنوز چکه می‌کند', owner1.id, owner1.roles);
    expect(back.status).toBe('REVIEWING');
    expect(back.reopenCount).toBe(1);
    expect(back.doneAt).toBeNull();
  });

  it('internal notes stay with staff; residents never see them', async () => {
    const { b, owner1, manager } = await setup();
    const r = (await svc.create(b.id, leak, owner1.id, owner1.roles)).request!;
    await svc.note(b.id, r.id, 'پیمانکار قبلی گران گرفت', true, manager.id, manager.roles);
    await svc.note(b.id, r.id, 'فردا ساعت ۱۰ می‌آییم', false, manager.id, manager.roles);
    const mine = await svc.get(b.id, r.id, owner1.id, owner1.roles);
    expect(mine.events.filter((e) => e.kind === 'note').map((e) => e.note)).toEqual(['فردا ساعت ۱۰ می‌آییم']);
    await expect(svc.note(b.id, r.id, 'x', true, owner1.id, owner1.roles)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('two people moving the same request at once: one wins', async () => {
    const { b, owner1, manager } = await setup();
    const r = (await svc.create(b.id, leak, owner1.id, owner1.roles)).request!;
    const results = await Promise.allSettled([
      svc.move(b.id, r.id, 'REVIEWING', undefined, manager.id, manager.roles),
      svc.move(b.id, r.id, 'CANCELED', 'تکراری بود', manager.id, manager.roles),
    ]);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((x) => x.status === 'rejected') as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(ConflictException);
  });

  it('a plan opens one request per turn, skips missed turns, and never stacks while one is open', async () => {
    const { b, manager } = await setup();
    const past = new Date(Date.now() - 20 * DAY).toISOString();
    const plan = await svc.createPlan(b.id, { title: 'نظافت هفتگی پارکینگ', kind: 'CLEANING', category: 'parking', location: 'پارکینگ', everyDays: 7, firstDueAt: past }, manager.id, manager.roles);
    const opened = await prisma.serviceRequest.findMany({ where: { planId: plan.id } });
    expect(opened).toHaveLength(1);
    const after = await prisma.maintenancePlan.findUniqueOrThrow({ where: { id: plan.id } });
    expect(after.nextDueAt.getTime()).toBeGreaterThan(Date.now());
    // a week later the first is still open: nothing new
    await svc.sweep(b.id, new Date(after.nextDueAt.getTime() + 1000));
    expect(await prisma.serviceRequest.count({ where: { planId: plan.id } })).toBe(1);
  });

  it('work left in DONE for a week closes by itself', async () => {
    const { b, owner1, manager } = await setup();
    const r = (await svc.create(b.id, leak, owner1.id, owner1.roles)).request!;
    await svc.move(b.id, r.id, 'DONE', undefined, manager.id, manager.roles);
    await svc.sweep(b.id, new Date(Date.now() + 8 * DAY));
    const got = await svc.get(b.id, r.id, owner1.id, owner1.roles);
    expect(got.status).toBe('CLOSED');
    expect(got.events.at(-1)?.kind).toBe('auto-close');
  });

  it('photos: only real images, at most four, and only for people who can see the request', async () => {
    const { b, owner1, tenant2 } = await setup();
    const r = (await svc.create(b.id, leak, owner1.id, owner1.roles)).request!;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(64)]).toString('base64');
    const p = await svc.addPhoto(b.id, r.id, { mime: 'image/png', dataBase64: png }, owner1.id, owner1.roles);
    await expect(svc.addPhoto(b.id, r.id, { mime: 'image/png', dataBase64: Buffer.from('<svg onload=x>').toString('base64') }, owner1.id, owner1.roles)).rejects.toBeInstanceOf(BadRequestException);
    for (let i = 0; i < 3; i++) await svc.addPhoto(b.id, r.id, { mime: 'image/png', dataBase64: png }, owner1.id, owner1.roles);
    await expect(svc.addPhoto(b.id, r.id, { mime: 'image/png', dataBase64: png }, owner1.id, owner1.roles)).rejects.toBeInstanceOf(ConflictException);
    expect((await svc.photo(b.id, r.id, p.id, owner1.id, owner1.roles)).mime).toBe('image/png');
    await expect(svc.photo(b.id, r.id, p.id, tenant2.id, tenant2.roles)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('stats count what is open, late and how residents rated the work', async () => {
    const { b, owner1, manager } = await setup();
    const r = (await svc.create(b.id, { ...leak, priority: 'URGENT' }, owner1.id, owner1.roles)).request!;
    await prisma.serviceRequest.update({ where: { id: r.id }, data: { dueAt: new Date(Date.now() - 1000) } });
    let s = await svc.stats(b.id);
    expect(s).toMatchObject({ open: 1, overdue: 1, urgent: 1 });
    await svc.move(b.id, r.id, 'DONE', undefined, manager.id, manager.roles);
    await svc.close(b.id, r.id, 5, undefined, owner1.id, owner1.roles);
    s = await svc.stats(b.id);
    expect(s).toMatchObject({ open: 0, done90: 1, rating: 5, onTimePct: 0 });
  });

  it('the timeline cannot be rewritten', async () => {
    const { b, owner1 } = await setup();
    const r = (await svc.create(b.id, leak, owner1.id, owner1.roles)).request!;
    await expect(prisma.requestEvent.deleteMany({ where: { requestId: r.id } })).rejects.toThrow(/append-only/);
  });
});
