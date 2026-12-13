/**
 * «رأی‌گیری» against PostgreSQL (skipped without DATABASE_URL). Each test builds its own building.
 */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PollsService } from '../polls/polls.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

describe.skipIf(!run)('polls against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let svc: PollsService;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    inbox = new InboxService(prisma);
    svc = new PollsService(prisma, new AuditService(prisma), inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `pl-${t}`, name: `برج آزمون ${t}` } });
    const units = await Promise.all(
      [['101', 'الف', '100'], ['102', 'الف', '80'], ['201', 'ب', '300'], ['202', 'ب', '120']].map(([number, block, areaM2]) => prisma.unit.create({ data: { buildingId: b.id, number, floor: 1, areaM2, block } })),
    );
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, roles: [role] as Role[] };
    };
    return {
      b, units,
      o1: await person('OWNER', units[0].id),
      t1: await person('TENANT', units[0].id),
      o2: await person('OWNER', units[1].id),
      o3: await person('OWNER', units[2].id),
      o4: await person('OWNER', units[3].id),
      manager: await person('MANAGER'),
      lobby: await person('LOBBY'),
    };
  }
  const titles = async (b: string, u: string) => (await inbox.list(b, u)).items.map((i) => i.title);

  it('owners vote once per unit; tenants are not asked on an owners poll', async () => {
    const { b, o1, t1, o2, o3, manager, lobby } = await setup();
    const p = await svc.create(b.id, { title: 'تعویض درِ پارکینگ با درِ برقی', closesAt: inDays(3), quorumPct: 50 }, manager.id, manager.roles);
    expect(p.options).toEqual(['موافقم', 'مخالفم']);
    expect((await titles(b.id, o1.id))[0]).toContain('رأی‌گیری');
    expect(await titles(b.id, t1.id)).toHaveLength(0);
    await expect(svc.get(b.id, p.id, t1.id, t1.roles)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.get(b.id, p.id, lobby.id, lobby.roles)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.create(b.id, { title: 'رأی‌گیری بی‌اجازه', closesAt: inDays(2) }, o1.id, o1.roles)).rejects.toBeInstanceOf(ForbiddenException);

    // before voting a resident does not see the tally
    const before = await svc.get(b.id, p.id, o1.id, o1.roles);
    expect(before.tally).toBeNull();
    expect(before.can.vote).toBe(true);
    await svc.vote(b.id, p.id, { choice: 0 }, o1.id);
    await expect(svc.vote(b.id, p.id, { choice: 1 }, o1.id)).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.vote(b.id, p.id, { choice: 1 }, t1.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.vote(b.id, p.id, { choice: 5 }, o2.id)).rejects.toBeInstanceOf(BadRequestException);
    await svc.vote(b.id, p.id, { choice: 1 }, o3.id);
    // the manager sees turnout and who is missing, never who voted what
    const m = await svc.get(b.id, p.id, manager.id, manager.roles);
    expect(m.tally?.turnoutPct).toBe(50);
    expect(m.tally?.quorumMet).toBe(true);
    expect(m.waiting).toEqual(['102', '202']);
    // a vote cannot be changed afterwards, even in the database
    await expect(prisma.pollVote.updateMany({ where: { pollId: p.id }, data: { choice: 1 } })).rejects.toThrow();
  });

  it('weighs by area, reminds the missing units, and closes with a result for everyone', async () => {
    const { b, o1, o2, o3, o4, manager } = await setup();
    const p = await svc.create(b.id, { title: 'سهم هزینهٔ نمای ساختمان', options: ['طرح سنگ', 'طرح آجر', 'فعلاً هیچ'], weight: 'AREA', closesAt: inDays(5), liveResults: true }, manager.id, manager.roles);
    await svc.vote(b.id, p.id, { choice: 0 }, o1.id);
    await svc.vote(b.id, p.id, { choice: 0 }, o2.id);
    // live results show after one's own vote
    expect((await svc.get(b.id, p.id, o2.id, o2.roles)).tally?.leader).toBe(0);
    await svc.vote(b.id, p.id, { choice: 1 }, o3.id);
    const r = await svc.remind(b.id, p.id, manager.id, manager.roles);
    expect(r.units).toBe(1);
    expect((await titles(b.id, o4.id))[0]).toContain('هنوز رأی نداده‌اید');
    await svc.close(b.id, p.id, manager.id, manager.roles);
    await expect(svc.vote(b.id, p.id, { choice: 0 }, o4.id)).rejects.toBeInstanceOf(ConflictException);
    const done = await svc.get(b.id, p.id, o4.id, o4.roles);
    expect(done.open).toBe(false);
    expect(done.tally?.leader).toBe(1); // 300 m² beats 100 + 80
    expect((await titles(b.id, o4.id))[0]).toContain('بسته شد');
    expect((await inbox.list(b.id, o1.id)).items[0].body).toContain('طرح آجر');
  });

  it('a block poll for residents asks the tenant, and closes on its own when time is up', async () => {
    const { b, o1, t1, o3, manager } = await setup();
    const p = await svc.create(b.id, { title: 'ساعت آرام بلوک الف', voters: 'RESIDENTS', audience: { blocks: ['الف'] }, closesAt: inDays(1) }, manager.id, manager.roles);
    expect(p.eligibleUnits).toBe(2);
    expect((await titles(b.id, t1.id))[0]).toContain('ساعت آرام');
    expect(await titles(b.id, o1.id)).toHaveLength(0);
    await expect(svc.get(b.id, p.id, o3.id, o3.roles)).rejects.toBeInstanceOf(NotFoundException);
    await svc.vote(b.id, p.id, { choice: 0 }, t1.id);
    await prisma.poll.update({ where: { id: p.id }, data: { closesAt: new Date(Date.now() - 1000) } });
    const list = await svc.list(b.id, t1.id, t1.roles);
    expect(list[0]).toMatchObject({ open: false });
    expect(list[0].tally?.turnoutPct).toBe(50);
    expect(await prisma.poll.findUniqueOrThrow({ where: { id: p.id } })).toHaveProperty('closedById', null);
  });

  it('rejects bad options and times', async () => {
    const { b, manager } = await setup();
    await expect(svc.create(b.id, { title: 'گزینهٔ تکراری', options: ['الف', 'الف'], closesAt: inDays(2) }, manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.create(b.id, { title: 'زمان گذشته', closesAt: inDays(-1) }, manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.create(b.id, { title: 'خیلی دور', closesAt: inDays(90) }, manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
  });
});
