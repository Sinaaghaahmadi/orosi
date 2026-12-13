/**
 * Notifications for every role against PostgreSQL (skipped without DATABASE_URL): the approvers hear of a new
 * expense and the maker of its outcome, each unit hears its statement is out (with a link to that statement),
 * everyone hears the report is published, and the inbox pages, filters and opens messages one by one.
 */
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../common/audit.service.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { InboxService, sectionOf } from '../inbox/inbox.service.js';
import { ChargesService } from '../journal/charges.service.js';
import { JournalService } from '../journal/journal.service.js';
import { PeriodsService } from '../periods/periods.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;

describe('inbox sections', () => {
  it('files every kind under one section; unknown kinds under the building', () => {
    expect(sectionOf('statement')).toBe('money');
    expect(sectionOf('job')).toBe('service');
    expect(sectionOf('key')).toBe('lobby');
    expect(sectionOf('something-new')).toBe('building');
  });
});

describe.skipIf(!run)('notifications against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let expenses: ExpensesService;
  let charges: ChargesService;
  let periods: PeriodsService;
  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    const journal = new JournalService(prisma, audit);
    inbox = new InboxService(prisma);
    charges = new ChargesService(prisma, journal, inbox);
    periods = new PeriodsService(prisma, audit, inbox);
    expenses = new ExpensesService(prisma, journal, audit, inbox);
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('reaches each role with a link to the right screen, and keeps a history', async () => {
    const t = randomBytes(4).toString('hex');
    const b = await prisma.building.create({ data: { slug: `nt-${t}`, name: `برج ${t}` } });
    const [u1, u2] = await Promise.all(['101', '102'].map((number) => prisma.unit.create({ data: { buildingId: b.id, number, floor: 1, areaM2: '100' } })));
    const person = async (role: 'MANAGER' | 'ACCOUNTANT' | 'BOARD' | 'OWNER' | 'TENANT', unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: role } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return u;
    };
    const manager = await person('MANAGER');
    const accountant = await person('ACCOUNTANT');
    const board = await person('BOARD');
    const owner = await person('OWNER', u1.id);
    const tenant = await person('TENANT', u2.id);

    await charges.issueMonthlyCharges(b.id, { year: 1406, month: 1, operatingTotalRial: '10000000', reservePerUnitRial: '0', dueDay: 15 }, manager.id);
    await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'R1' }, accountant.id, ['ACCOUNTANT']);
    await charges.recordPayment(b.id, { unitId: u2.id, amountRial: '5000000', bankReference: 'R2' }, accountant.id, ['ACCOUNTANT']);

    // expense: band A goes to managers and board, never back to its maker
    const e = await expenses.create(b.id, { title: 'تعمیر در', category: 'maintenance', fund: 'OPERATING', amountRial: '3000000', evidence: [{ kind: 'INVOICE', fileKey: 'x.pdf', sha256: 'a'.repeat(64) }] }, manager.id);
    const toBoard = (await inbox.list(b.id, board.id, { section: 'money' })).items.find((n) => n.kind === 'expense');
    expect(toBoard).toMatchObject({ link: `/console/expenses/${e.id}`, title: 'هزینهٔ تازه منتظر تأیید شما: تعمیر در', section: 'money' });
    expect(toBoard?.body).toContain('۳۰۰٬۰۰۰ تومان');
    expect((await inbox.list(b.id, manager.id)).items.some((n) => n.kind === 'expense')).toBe(false);
    await expenses.decide(b.id, e.id, board.id, ['BOARD'], 'APPROVED');
    expect((await inbox.list(b.id, manager.id, { section: 'money' })).items[0].title).toBe('هزینهٔ «تعمیر در» تأیید و در دفتر ثبت شد');

    // the month closes: each unit hears of its own statement; the report goes to everyone but its publisher
    await periods.close(b.id, 1406, 1, accountant.id);
    const st2 = await prisma.statement.findFirstOrThrow({ where: { unitId: u2.id } });
    const tn = (await inbox.list(b.id, tenant.id)).items.find((n) => n.kind === 'statement');
    expect(tn).toMatchObject({ link: `/statements/${st2.id}` });
    expect(tn?.title).toMatch(/صورت‌حساب .* صادر شد؛ پرداخت‌شده است/);
    await periods.publish(b.id, 1406, 1, accountant.id);
    expect((await inbox.list(b.id, owner.id)).items[0]).toMatchObject({ kind: 'report', link: '/building' });
    expect((await inbox.list(b.id, accountant.id)).items.some((n) => n.kind === 'report')).toBe(false);

    // history: pages, filters, unread, opening one reads only that one
    for (let i = 0; i < 5; i++) await inbox.toUsers(b.id, [owner.id], { kind: 'notice', title: `اطلاعیه ${i}`, urgent: i === 4 });
    const all = await inbox.list(b.id, owner.id, { take: 3 });
    expect(all.items).toHaveLength(3);
    const page2 = await inbox.list(b.id, owner.id, { take: 3, before: all.next! });
    expect(page2.items.map((n) => n.id)).not.toContain(all.items[2].id);
    expect(all.sections.building.unread).toBe(5);
    expect((await inbox.list(b.id, owner.id, { urgent: true })).items.map((n) => n.title)).toEqual(['اطلاعیه 4']);
    const before = all.unread;
    const opened = await inbox.get(b.id, owner.id, all.items[0].id);
    expect(opened?.wasUnread).toBe(true);
    expect((await inbox.count(b.id, owner.id)).unread).toBe(before - 1);
    expect(await inbox.get(b.id, tenant.id, all.items[0].id)).toBeNull();
    await inbox.read(b.id, owner.id);
    expect((await inbox.list(b.id, owner.id, { unread: true })).items).toHaveLength(0);
  });
});
