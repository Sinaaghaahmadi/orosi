/**
 * «حساب واحد» against PostgreSQL (skipped without DATABASE_URL): a resident's transfer report through the
 * accountant's check, debt reminders, and the no-debt certificate. Each test builds its own building.
 */
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import { DuesService } from '../dues/dues.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { ChargesService } from '../journal/charges.service.js';
import { JournalService } from '../journal/journal.service.js';
import { PeriodsService } from '../periods/periods.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { phone } from './phone.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
// a 1x1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe.skipIf(!run)('dues against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let charges: ChargesService;
  let periods: PeriodsService;
  let dues: DuesService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    inbox = new InboxService(prisma, sms);
    charges = new ChargesService(prisma, new JournalService(prisma, audit), inbox);
    periods = new PeriodsService(prisma, audit);
    dues = new DuesService(prisma, audit, inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `du-${t}`, name: `برج آزمون ${t}` } });
    const [u1, u2] = await Promise.all(['101', '102'].map((number) => prisma.unit.create({ data: { buildingId: b.id, number, floor: 1, areaM2: '100' } })));
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    const r = { b, u1, u2, owner1: await person('OWNER', u1.id), tenant1: await person('TENANT', u1.id), owner2: await person('OWNER', u2.id), manager: await person('MANAGER'), accountant: await person('ACCOUNTANT') };
    // 500,000 toman per unit, closed long past its due day: both units overdue
    await charges.issueMonthlyCharges(b.id, { year: 1404, month: 1, operatingTotalRial: '10000000', reservePerUnitRial: '0', dueDay: 15 }, r.manager.id);
    await periods.close(b.id, 1404, 1, r.accountant.id);
    await charges.issueMonthlyCharges(b.id, { year: 1404, month: 2, operatingTotalRial: '10000000', reservePerUnitRial: '0', dueDay: 15 }, r.manager.id);
    return r;
  }
  it('binds the report to a published unit statement and rechecks its balance', async () => {
    const { b, u1, u2, owner1, owner2, accountant } = await setup();
    const statement = await prisma.statement.findFirstOrThrow({ where: { unitId: u1.id } });
    const input = { statementId: statement.id, unitId: u1.id, amountRial: '1200000',
      expectedOutstandingRial: '5000000', bankReference: 'TEST-2041', paidOn: today() };
    await expect(dues.report(b.id, input, owner1.id)).rejects.toBeInstanceOf(ForbiddenException);
    await periods.publish(b.id, 1404, 1, accountant.id);
    await expect(dues.report(b.id, { ...input, unitId: u2.id }, owner2.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(dues.report(b.id, { ...input, expectedOutstandingRial: '1' }, owner1.id)).rejects.toBeInstanceOf(ConflictException);
    await expect(dues.report(b.id, input, owner1.id)).resolves.toMatchObject({ unit: '101', status: 'PENDING' });
  });

  const today = () => new Date().toISOString();

  it('a tenant reports a transfer with its receipt; the accountant confirms it and the tenant hears', async () => {
    const { b, u1, tenant1, accountant, owner2 } = await setup();
    const p = await dues.report(b.id, { amountRial: '5000000', bankReference: 'SATNA-778812', paidOn: today(), receipt: { mime: 'image/png', dataBase64: PNG } }, tenant1.id);
    expect(p).toMatchObject({ status: 'PENDING', source: 'RESIDENT', hasReceipt: true, unit: '101' });
    expect((await inbox.list(b.id, accountant.id)).items[0].title).toContain('گزارش واریز واحد');
    // the same tracking number again, or someone else's unit, is refused
    await expect(dues.report(b.id, { amountRial: '5000000', bankReference: 'SATNA-778812', paidOn: today() }, tenant1.id)).rejects.toBeInstanceOf(ConflictException);
    await expect(dues.report(b.id, { unitId: u1.id, amountRial: '5000000', bankReference: 'X-1234', paidOn: today() }, owner2.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(dues.report(b.id, { amountRial: '0', bankReference: 'X-9999', paidOn: today() }, tenant1.id)).rejects.toBeInstanceOf(BadRequestException);
    await expect(dues.report(b.id, { amountRial: '10', bankReference: 'X-8888', paidOn: today(), receipt: { mime: 'image/png', dataBase64: Buffer.from('not an image').toString('base64') } }, tenant1.id)).rejects.toBeInstanceOf(BadRequestException);
    // nothing reaches the ledger before the accountant checks it
    expect(await dues.owed(u1.id)).toBe(10_000_000n);
    await charges.confirmPayment(b.id, p.id, accountant.id, accountant.roles);
    expect(await dues.owed(u1.id)).toBe(5_000_000n);
    const heard = (await inbox.list(b.id, tenant1.id)).items[0];
    expect(heard.title).toContain('تأیید شد');
    const mine = await dues.mine(b.id, tenant1.id);
    expect(mine.payments[0].status).toBe('POSTED');
    expect(mine.units[0].owedRial).toBe('5000000');
    expect((await dues.receipt(b.id, p.id, tenant1.id, tenant1.roles)).mime).toBe('image/png');
    await expect(dues.receipt(b.id, p.id, owner2.id, owner2.roles)).rejects.toThrow();
  });

  it('a rejected report reaches the resident with the reason', async () => {
    const { b, owner2, accountant } = await setup();
    const p = await dues.report(b.id, { amountRial: '5000000', bankReference: 'PAYA-1000', paidOn: today() }, owner2.id);
    await charges.rejectPayment(b.id, p.id, accountant.id, 'در صورت‌حساب بانک پیدا نشد');
    const n = (await inbox.list(b.id, owner2.id)).items[0];
    expect(n).toMatchObject({ title: 'واریز شما تأیید نشد', urgent: true });
    expect(n.body).toContain('پیدا نشد');
  });

  it('reminds overdue units once in a few days, owner and tenant alike', async () => {
    const { b, u1, owner1, tenant1, owner2, manager, accountant } = await setup();
    const list = await dues.debtors(b.id, manager.roles);
    expect(list.map((d) => d.number).sort()).toEqual(['101', '102']);
    expect(list[0]).toMatchObject({ owedRial: '10000000', overdue: 1 });
    await expect(dues.debtors(b.id, owner1.roles)).rejects.toBeInstanceOf(ForbiddenException);
    sent.length = 0;
    const r = await dues.remind(b.id, undefined, manager.id, manager.roles);
    expect(r).toMatchObject({ reminded: 2, skipped: 0, unreachable: 0, people: 3 });
    expect((await inbox.list(b.id, tenant1.id)).items[0].title).toContain('یادآوری شارژ');
    expect(sent.filter((x) => x.startsWith(owner2.phone))).toHaveLength(1);
    const again = await dues.remind(b.id, [u1.id], accountant.id, accountant.roles);
    expect(again).toMatchObject({ reminded: 0, skipped: 1 });
  });

  it('a unit nobody has joined is counted as unreachable, not as reminded', async () => {
    const { b, u2, manager } = await setup();
    await prisma.membership.deleteMany({ where: { buildingId: b.id, unitId: u2.id } });
    expect((await dues.debtors(b.id, manager.roles)).find((d) => d.unitId === u2.id)).toMatchObject({ reachable: false });
    const r = await dues.remind(b.id, undefined, manager.id, manager.roles);
    expect(r).toMatchObject({ reminded: 1, skipped: 0, unreachable: 1, people: 2 });
  });

  it('a no-debt certificate only for an owner whose unit owes nothing, verifiable by its code', async () => {
    const { b, u1, owner1, tenant1, accountant } = await setup();
    await expect(dues.issueClearance(b.id, {}, owner1.id, owner1.roles)).rejects.toBeInstanceOf(ConflictException);
    await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '12000000', bankReference: 'REF-PAID' }, accountant.id, ['ACCOUNTANT']);
    await expect(dues.issueClearance(b.id, {}, tenant1.id, tenant1.roles)).rejects.toBeInstanceOf(ForbiddenException);
    const c = await dues.issueClearance(b.id, { purpose: 'فروش واحد' }, owner1.id, owner1.roles);
    expect(c).toMatchObject({ number: 1, unit: '101', valid: true, balanceRial: '-2000000' });
    expect(c.code).toMatch(/^[2-9A-Z]{8}$/);
    const v = await dues.verifyClearance(c.code.toLowerCase());
    expect(v).toMatchObject({ valid: true, unit: '101' });
    expect(v).not.toHaveProperty('balanceRial');
    expect(await dues.verifyClearance('NOPE1234')).toEqual({ valid: false });
    await expect(prisma.clearance.update({ where: { id: c.id }, data: { purpose: 'x' } })).rejects.toThrow();
  });
});
