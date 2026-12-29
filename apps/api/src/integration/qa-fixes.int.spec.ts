/**
 * Database-backed tests for the fixes from the full role check (December 2026). They run against a real
 * PostgreSQL with the migrations applied (CI has one; locally: DATABASE_URL=... pnpm --filter api test) and are
 * skipped when DATABASE_URL is not set. Every test builds its own building, so they never touch the demo data.
 */
import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { SmsService } from '../auth/sms.service.js';
import { BuildingsService } from '../buildings/buildings.service.js';
import { AuditService } from '../common/audit.service.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { ChargesService } from '../journal/charges.service.js';
import { JournalService } from '../journal/journal.service.js';
import { PeriodsService } from '../periods/periods.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sweepOverdue } from '../statements/statement-status.js';
import { phone } from './phone.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const sha = 'a'.repeat(64);

describe.skipIf(!run)('QA fixes against PostgreSQL', () => {
  let prisma: PrismaService;
  let journal: JournalService;
  let charges: ChargesService;
  let periods: PeriodsService;
  let expenses: ExpensesService;
  let buildings: BuildingsService;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    journal = new JournalService(prisma, audit);
    charges = new ChargesService(prisma, journal);
    periods = new PeriodsService(prisma, audit);
    expenses = new ExpensesService(prisma, journal, audit);
    buildings = new BuildingsService(prisma, journal, audit);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  /** A building with two units of equal area and a manager, accountant and board member. */
  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `qa-${t}`, name: `ساختمان آزمون ${t}` } });
    const [u1, u2] = await Promise.all([
      prisma.unit.create({ data: { buildingId: b.id, number: '101', floor: 1, areaM2: '100' } }),
      prisma.unit.create({ data: { buildingId: b.id, number: '102', floor: 1, areaM2: '100' } }),
    ]);
    const user = async (role: 'MANAGER' | 'ACCOUNTANT' | 'BOARD') => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: role } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role } });
      return u;
    };
    return { b, u1, u2, manager: await user('MANAGER'), accountant: await user('ACCOUNTANT'), board: await user('BOARD') };
  }

  // 1,000,000 toman operating total over two equal units = 500,000 toman (5,000,000 rial) each, no reserve
  const charge = (year: number, month: number) => ({ year, month, operatingTotalRial: '10000000', reservePerUnitRial: '0', dueDay: 15 });
  const status = async (periodYear: number, periodMonth: number, unitId: string) =>
    (await prisma.statement.findFirstOrThrow({ where: { unitId, period: { year: periodYear, month: periodMonth } } })).status;

  it('previews exact per-unit charge shares without writes and issues the same amounts only after confirmation', async () => {
    const { b, u1, u2, manager } = await setup();
    const input = { year: 1406, month: 6, operatingTotalRial: '10000000', reservePerUnitRial: '1000000', dueDay: 31 };
    const preview = await charges.previewMonthlyCharges(b.id, input);
    expect(preview).toMatchObject({
      requestedDueDay: 31,
      appliedDueDay: 30,
      dueDayAdjusted: true,
      operatingTotalRial: '10000000',
      reserveTotalRial: '2000000',
      totalRial: '12000000',
    });
    expect(preview.units.map((u) => [u.unitId, u.operatingRial, u.reserveRial, u.amountRial])).toEqual([
      [u1.id, '5000000', '1000000', '6000000'],
      [u2.id, '5000000', '1000000', '6000000'],
    ]);
    expect(await prisma.fiscalPeriod.count({ where: { buildingId: b.id } })).toBe(0);
    expect(await prisma.journalEntry.count({ where: { buildingId: b.id } })).toBe(0);
    expect(await prisma.statement.count({ where: { buildingId: b.id } })).toBe(0);

    // A changed unit after review invalidates the snapshot; nothing is issued from a stale preview.
    await prisma.unit.update({ where: { id: u2.id }, data: { areaM2: '120' } });
    await expect(charges.issueMonthlyCharges(b.id, { ...input, previewHash: preview.previewHash }, manager.id)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.journalEntry.count({ where: { buildingId: b.id } })).toBe(0);

    const refreshed = await charges.previewMonthlyCharges(b.id, input);
    const issued = await charges.issueMonthlyCharges(b.id, { ...input, previewHash: refreshed.previewHash }, manager.id);
    expect(issued.units.map((u) => [u.unitId, u.amountRial])).toEqual(refreshed.units.map((u) => [u.unitId, u.amountRial]));
  });

  it('uses verified resident counts stored on units without inferring them from memberships', async () => {
    const { b, u1, u2, manager } = await setup();
    await buildings.setResidentCount(b.id, u1.id, 1, manager.id);
    await buildings.setResidentCount(b.id, u2.id, 3, manager.id);
    const context = await charges.chargeAllocationUnits(b.id);
    expect(context.map((u) => u.residentCount)).toEqual([1, 3]);
    const preview = await charges.previewMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      allocationComponents: [{ method: 'PERSON', percent: 100 }],
    });
    expect(preview.units.map((u) => u.operatingRial)).toEqual(['300000', '900000']);
    await buildings.setResidentCount(b.id, u2.id, 4, manager.id);
    await expect(charges.issueMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      previewHash: preview.previewHash, allocationComponents: [{ method: 'PERSON', percent: 100 }],
    }, manager.id)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.fiscalPeriod.count({ where: { buildingId: b.id } })).toBe(0);
  });

  it('allocates a mixed monthly charge by area and actual resident counts with exact totals', async () => {
    const { b, u1, u2 } = await setup();
    const preview = await charges.previewMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      allocationComponents: [
        { method: 'AREA', percent: 50 },
        { method: 'PERSON', percent: 50, unitValues: { [u1.id]: '1', [u2.id]: '3' } },
      ],
    });
    expect(preview.units.map((u) => [u.unitId, u.operatingRial])).toEqual([[u1.id, '450000'], [u2.id, '750000']]);
    expect(preview.units.reduce((sum, u) => sum + BigInt(u.operatingRial), 0n).toString()).toBe('1200000');
    expect(preview.units[0].breakdown.map((x) => [x.method, x.percent, x.amountRial])).toEqual([['AREA', 50, '300000'], ['PERSON', 50, '150000']]);
    expect(await prisma.fiscalPeriod.count({ where: { buildingId: b.id } })).toBe(0);

    await expect(charges.previewMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      allocationComponents: [{ method: 'PERSON', percent: 100, unitValues: { [u1.id]: '1' } }],
    })).rejects.toBeInstanceOf(BadRequestException);
    await expect(charges.previewMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      allocationComponents: [{ method: 'AREA', percent: 70 }, { method: 'EQUAL', percent: 20 }],
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allocates by active unit parking spots and measured consumption weights', async () => {
    const { b, u1, u2, manager } = await setup();
    await prisma.parkingSpot.createMany({ data: [
      { buildingId: b.id, unitId: u1.id, code: 'P-QA-1' },
      { buildingId: b.id, unitId: u2.id, code: 'P-QA-2' },
      { buildingId: b.id, unitId: u2.id, code: 'P-QA-3' },
      { buildingId: b.id, unitId: u2.id, code: 'P-QA-4', active: false },
    ] });
    const context = await charges.chargeAllocationUnits(b.id);
    expect(context.map((u) => u.activeParkingSpots)).toEqual([1, 2]);
    const parking = await charges.previewMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      allocationComponents: [{ method: 'PARKING', percent: 100 }],
    });
    expect(parking.units.map((u) => u.operatingRial)).toEqual(['400000', '800000']);
    await prisma.parkingSpot.create({ data: { buildingId: b.id, unitId: u1.id, code: 'P-QA-5' } });
    await expect(charges.issueMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      previewHash: parking.previewHash, allocationComponents: [{ method: 'PARKING', percent: 100 }],
    }, manager.id)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.fiscalPeriod.count({ where: { buildingId: b.id } })).toBe(0);
    const usage = await charges.previewMonthlyCharges(b.id, {
      year: 1406, month: 7, operatingTotalRial: '1200000', reservePerUnitRial: '0', dueDay: 15,
      allocationComponents: [{ method: 'USAGE', percent: 100, unitValues: { [u1.id]: '1.5', [u2.id]: '2.5' } }],
    });
    expect(usage.units.map((u) => u.operatingRial)).toEqual(['450000', '750000']);
  });

  it('previews and issues a single exact batch across a 64-unit building', async () => {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `qa-batch-${t}`, name: 'ساختمان آزمون صدور انبوه' } });
    const units = await prisma.unit.createManyAndReturn({ data: Array.from({ length: 64 }, (_, i) => ({ buildingId: b.id, number: String(i + 1).padStart(3, '0'), floor: Math.floor(i / 4) + 1, areaM2: String(60 + (i % 5) * 10) })) });
    const manager = await prisma.user.create({ data: { phone: phone(), displayName: 'مدیر آزمون انبوه' } });
    await prisma.membership.create({ data: { userId: manager.id, buildingId: b.id, role: 'MANAGER' } });
    const input = { year: 1406, month: 8, operatingTotalRial: '64000000', reservePerUnitRial: '10000', dueDay: 15, allocationComponents: [{ method: 'EQUAL', percent: 100 }] };
    const preview = await charges.previewMonthlyCharges(b.id, input);
    expect(preview.units).toHaveLength(64);
    expect(preview.units.every((u) => u.operatingRial === '1000000' && u.reserveRial === '10000')).toBe(true);
    expect(preview.units.reduce((sum, u) => sum + BigInt(u.amountRial), 0n).toString()).toBe('64640000');
    expect(await prisma.journalEntry.count({ where: { buildingId: b.id } })).toBe(0);
    const issued = await charges.issueMonthlyCharges(b.id, { ...input, previewHash: preview.previewHash }, manager.id);
    expect(issued.units).toHaveLength(64);
    expect(await prisma.journalEntry.count({ where: { buildingId: b.id, kind: 'CHARGE' } })).toBe(64);
    expect(issued.units.reduce((sum, u) => sum + BigInt(u.amountRial), 0n).toString()).toBe('64640000');
    expect(units).toHaveLength(64);
  });

  it('a unit that paid its charge before the month closed gets a PAID statement (issue 1)', async () => {
    const { b, u1, u2, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1406, 1), manager.id); // statement due 15 Ordibehesht 1406: in the future
    await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'REF-1' }, accountant.id, ['ACCOUNTANT']);
    await charges.recordPayment(b.id, { unitId: u2.id, amountRial: '2000000', bankReference: 'REF-2' }, accountant.id, ['ACCOUNTANT']);
    const closed = await periods.close(b.id, 1406, 1, accountant.id);
    expect(closed.statementsIssued).toBe(2);
    expect(await status(1406, 1, u1.id)).toBe('PAID');
    expect(await status(1406, 1, u2.id)).toBe('PARTIAL');
  });

  it('the due day sent with the charge is the one the statement uses', async () => {
    const { b, u1, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, { ...charge(1406, 1), dueDay: 20 }, manager.id);
    await periods.close(b.id, 1406, 1, accountant.id);
    const st = await prisma.statement.findFirstOrThrow({ where: { unitId: u1.id } });
    expect(st.dueDate.toISOString().slice(0, 10)).toBe('2027-05-10'); // 20 Ordibehesht 1406
  });

  it('a payment settles the oldest statement first and updates it, not only the latest (issue 2)', async () => {
    const { b, u1, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1404, 1), manager.id);
    await periods.close(b.id, 1404, 1, accountant.id); // due 15 Ordibehesht 1404: long past
    expect(await status(1404, 1, u1.id)).toBe('OVERDUE'); // overdue as soon as it is issued past its due day
    await charges.issueMonthlyCharges(b.id, charge(1404, 2), manager.id);
    await periods.close(b.id, 1404, 2, accountant.id);
    expect(await status(1404, 2, u1.id)).toBe('OVERDUE');

    // pays one month: the older statement is settled, the newer one stays overdue
    await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'REF-3' }, accountant.id, ['ACCOUNTANT']);
    expect(await status(1404, 1, u1.id)).toBe('PAID');
    expect(await status(1404, 2, u1.id)).toBe('OVERDUE');
  });

  it('a DUE statement turns OVERDUE once its due day passes, without any payment (issue 2)', async () => {
    const { b, u1, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1406, 1), manager.id);
    await periods.close(b.id, 1406, 1, accountant.id);
    expect(await status(1406, 1, u1.id)).toBe('DUE');
    const st = await prisma.statement.findFirstOrThrow({ where: { unitId: u1.id } });
    expect(await sweepOverdue(prisma, { buildingId: b.id }, st.dueDate)).toBe(0); // the due day itself is still in time
    expect(await sweepOverdue(prisma, { buildingId: b.id }, new Date(st.dueDate.getTime() + 25 * 3600 * 1000))).toBe(2);
    expect(await status(1406, 1, u1.id)).toBe('OVERDUE');
  });

  it('reversing a payment puts the statement back to unpaid (issue 2)', async () => {
    const { b, u1, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1406, 1), manager.id);
    await periods.close(b.id, 1406, 1, accountant.id);
    const pay = await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'REF-4' }, accountant.id, ['ACCOUNTANT']);
    expect(await status(1406, 1, u1.id)).toBe('PAID');
    const open = await prisma.fiscalPeriod.findFirstOrThrow({ where: { buildingId: b.id, status: 'OPEN' } });
    await journal.reverse(b.id, pay.entry!.id, open.id, 'ثبت اشتباه پرداخت در آزمون', accountant.id);
    expect(await status(1406, 1, u1.id)).toBe('DUE');
  });

  it('the fund cannot go negative: the balance is checked again at final approval (issue 3)', async () => {
    const { b, u1, u2, manager, accountant, board } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1406, 1), manager.id);
    await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'REF-5' }, accountant.id, ['ACCOUNTANT']);
    await charges.recordPayment(b.id, { unitId: u2.id, amountRial: '5000000', bankReference: 'REF-6' }, accountant.id, ['ACCOUNTANT']);
    // operating fund: 10,000,000 rial. Two expenses of 6,000,000 each pass the check at creation.
    const mk = () =>
      expenses.create(b.id, { title: 'تعمیر', category: 'maintenance', fund: 'OPERATING', amountRial: '6000000', evidence: [{ kind: 'INVOICE', fileKey: 'qa/inv.pdf', sha256: sha }] }, manager.id);
    const e1 = await mk();
    const e2 = await mk();
    expect((await expenses.decide(b.id, e1.id, board.id, ['BOARD'], 'APPROVED')).status).toBe('POSTED');
    await expect(expenses.decide(b.id, e2.id, board.id, ['BOARD'], 'APPROVED')).rejects.toBeInstanceOf(ConflictException);
    // the refused approval left nothing behind: still pending, no approval row, and the fund is not negative
    const after = await expenses.get(b.id, e2.id);
    expect(after.status).toBe('PENDING');
    expect(after.approvals).toHaveLength(0);
    expect((await journal.fundBalances(b.id)).OPERATING).toBe('4000000');
  });

  it('two final approvals at the same moment cannot both spend the same balance (issue 3)', async () => {
    const { b, u1, u2, manager, accountant, board } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1406, 1), manager.id);
    await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'REF-7' }, accountant.id, ['ACCOUNTANT']);
    await charges.recordPayment(b.id, { unitId: u2.id, amountRial: '5000000', bankReference: 'REF-8' }, accountant.id, ['ACCOUNTANT']);
    const mk = () =>
      expenses.create(b.id, { title: 'تعمیر', category: 'maintenance', fund: 'OPERATING', amountRial: '6000000', evidence: [{ kind: 'INVOICE', fileKey: 'qa/inv.pdf', sha256: sha }] }, manager.id);
    const [e1, e2] = [await mk(), await mk()];
    const results = await Promise.allSettled([expenses.decide(b.id, e1.id, board.id, ['BOARD'], 'APPROVED'), expenses.decide(b.id, e2.id, board.id, ['BOARD'], 'APPROVED')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(BigInt((await journal.fundBalances(b.id)).OPERATING)).toBeGreaterThanOrEqual(0n);
  });

  it('a payment the manager records waits for the accountant before it counts (maker–checker)', async () => {
    const { b, u1, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1406, 1), manager.id);
    await periods.close(b.id, 1406, 1, accountant.id);
    const p = await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'REF-9' }, manager.id, ['MANAGER']);
    expect(p.status).toBe('PENDING');
    expect(p.entry).toBeNull();
    expect(await status(1406, 1, u1.id)).toBe('DUE');
    expect((await journal.fundBalances(b.id)).OPERATING).toBe('0');
    expect((await charges.listPayments(b.id, 'PENDING')).map((x) => x.id)).toEqual([p.id]);

    const done = await charges.confirmPayment(b.id, p.id, accountant.id, ['ACCOUNTANT']);
    expect(done.status).toBe('POSTED');
    expect(done.checker?.id).toBe(accountant.id);
    expect(done.entry).not.toBeNull();
    expect(await status(1406, 1, u1.id)).toBe('PAID');
    await expect(charges.confirmPayment(b.id, p.id, accountant.id, ['ACCOUNTANT'])).rejects.toBeInstanceOf(ConflictException);
  });

  it('nobody confirms their own payment, and a rejected payment never reaches the journal', async () => {
    const { b, u1, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1406, 1), manager.id);
    const p = await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '1000000', bankReference: 'REF-10' }, manager.id, ['MANAGER']);
    await expect(charges.confirmPayment(b.id, p.id, manager.id, ['MANAGER', 'ACCOUNTANT'])).rejects.toBeInstanceOf(ForbiddenException);
    await expect(charges.rejectPayment(b.id, p.id, accountant.id, 'کوتاه')).rejects.toBeInstanceOf(BadRequestException);
    const r = await charges.rejectPayment(b.id, p.id, accountant.id, 'در صورت‌حساب بانک پیدا نشد');
    expect(r.status).toBe('REJECTED');
    expect(r.entry).toBeNull();
    expect(await prisma.journalEntry.count({ where: { buildingId: b.id, kind: 'PAYMENT' } })).toBe(0);
    await expect(charges.confirmPayment(b.id, p.id, accountant.id, ['ACCOUNTANT'])).rejects.toBeInstanceOf(ConflictException);
  });

  it('the units list flags a unit that still owes an older month as overdue, with that month’s amount', async () => {
    const { b, u1, u2, manager, accountant } = await setup();
    await charges.issueMonthlyCharges(b.id, charge(1404, 1), manager.id);
    await periods.close(b.id, 1404, 1, accountant.id); // overdue
    await charges.recordPayment(b.id, { unitId: u2.id, amountRial: '5000000', bankReference: 'REF-11' }, accountant.id, ['ACCOUNTANT']);
    await charges.issueMonthlyCharges(b.id, { ...charge(1406, 1), year: 1404, month: 2 }, manager.id);
    await periods.close(b.id, 1404, 2, accountant.id);
    const rows = await buildings.units(b.id);
    const r1 = rows.find((r) => r.id === u1.id)!;
    const r2 = rows.find((r) => r.id === u2.id)!;
    expect(r1.standing).toBe('OVERDUE');
    expect(r1.overdueCount).toBe(2);
    expect(r1.oldestOverdue?.amountRial).toBe('5000000');
    expect(r2.overdueCount).toBe(1); // paid Farvardin, owes Ordibehesht
  });

  it('limits sign-in code requests per client address', async () => {
    const jwt = new JwtService({ secret: 'qa-secret' });
    const auth = new AuthService(prisma, jwt, new SmsService());
    const ip = `198.51.100.${Math.floor(Math.random() * 250)}-${tag()}`;
    await prisma.otpCode.createMany({ data: Array.from({ length: 30 }, () => ({ phone: phone(), codeHash: 'x', expiresAt: new Date(Date.now() + 60_000), ip })) });
    await expect(auth.requestOtp('09120000001', ip)).rejects.toMatchObject({ status: 429 });
  });

  it('the admin who creates a building is its admin and sees it (issue 4)', async () => {
    const admin = await prisma.user.create({ data: { phone: phone(), displayName: 'ادمین آزمون' } });
    const b = await buildings.create({ slug: `qa-new-${tag()}`, name: 'برج آزمایشی' }, admin.id);
    const m = await prisma.membership.findFirst({ where: { userId: admin.id, buildingId: b.id } });
    expect(m?.role).toBe('ADMIN');
    expect((await buildings.mine(admin.id)).map((x) => x.id)).toContain(b.id);
    const summary = await buildings.summary(b.id, admin.id);
    expect(summary.unitCount).toBe(0);
  });

  it('signing out revokes the token itself, not only the cookie', async () => {
    const jwt = new JwtService({ secret: 'qa-secret', signOptions: { expiresIn: 3600 } });
    const auth = new AuthService(prisma, jwt, new SmsService());
    const guard = new AuthGuard({ getAllAndOverride: () => false } as unknown as Reflector, jwt, prisma);
    const u = await prisma.user.create({ data: { phone: phone() } });
    const token = await jwt.signAsync({ sub: u.id, phone: u.phone }, { jwtid: `qa-${tag()}` });
    const req: { headers: Record<string, string>; cookies: Record<string, string>; user?: unknown; session?: { jti: string; exp: number } } = { headers: { authorization: `Bearer ${token}` }, cookies: {} };
    const ctx = { getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;

    expect(await guard.canActivate(ctx)).toBe(true);
    await auth.revoke(req.session!, u.id);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);

    // a token without an id cannot be revoked, so it is not accepted
    req.headers.authorization = `Bearer ${await jwt.signAsync({ sub: u.id, phone: u.phone })}`;
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
