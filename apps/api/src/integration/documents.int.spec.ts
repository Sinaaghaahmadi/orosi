/**
 * Documents against PostgreSQL (skipped without DATABASE_URL): the file behind each piece of evidence is stored once,
 * only if it matches the fingerprint recorded with the expense, only by its maker or the manager; anyone in the
 * building can open it; and each statement line carries the papers of the month's spending from its own fund.
 */
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../common/audit.service.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { ChargesService } from '../journal/charges.service.js';
import { JournalService } from '../journal/journal.service.js';
import { PeriodsService } from '../periods/periods.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StatementsService } from '../statements/statements.service.js';
import { phone } from './phone.js';

const run = !!process.env.DATABASE_URL;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const jpeg = (tag: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(tag)]);
const pdf = (tag: string) => Buffer.from(`%PDF-1.4\n% ${tag}\n`);

describe.skipIf(!run)('documents against PostgreSQL', () => {
  let prisma: PrismaService;
  let expenses: ExpensesService;
  let charges: ChargesService;
  let periods: PeriodsService;
  let statements: StatementsService;
  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    const journal = new JournalService(prisma, audit);
    charges = new ChargesService(prisma, journal);
    periods = new PeriodsService(prisma, audit);
    expenses = new ExpensesService(prisma, journal, audit);
    statements = new StatementsService(prisma);
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('stores each file once, checked against its fingerprint, and shows it behind the statement', async () => {
    const t = randomBytes(4).toString('hex');
    const b = await prisma.building.create({ data: { slug: `doc-${t}`, name: `برج ${t}` } });
    const u1 = await prisma.unit.create({ data: { buildingId: b.id, number: '101', floor: 1, areaM2: '100' } });
    const person = async (role: 'MANAGER' | 'ACCOUNTANT' | 'BOARD' | 'OWNER', unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: role } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return u;
    };
    const manager = await person('MANAGER');
    const accountant = await person('ACCOUNTANT');
    const board = await person('BOARD');
    const owner = await person('OWNER', u1.id);

    await charges.issueMonthlyCharges(b.id, { year: 1406, month: 2, operatingTotalRial: '10000000', reservePerUnitRial: '2000000', dueDay: 15 }, manager.id);
    await charges.recordPayment(b.id, { unitId: u1.id, amountRial: '12000000', bankReference: 'R1' }, accountant.id, ['ACCOUNTANT']);

    const invoice = pdf(`invoice ${t}`), photo = jpeg(`photo ${t}`);
    const e = await expenses.create(b.id, { title: 'تعمیر در', category: 'maintenance', fund: 'OPERATING', amountRial: '3000000', evidence: [
      { kind: 'INVOICE', fileKey: 'upload/invoice.pdf', sha256: sha(invoice) },
      { kind: 'PHOTO', fileKey: 'upload/door.jpg', sha256: sha(photo) },
    ] }, manager.id);
    const [inv, ph] = e.evidence;
    expect(inv).toMatchObject({ kind: 'INVOICE', name: 'invoice.pdf', mime: null });

    // a different file than the one promised is refused; so is a file that is not what it claims to be
    await expect(expenses.attachFile(b.id, e.id, inv.id, { mime: 'application/pdf', dataBase64: pdf('other').toString('base64') }, manager.id, ['MANAGER'])).rejects.toThrow('اثر انگشت');
    await expect(expenses.attachFile(b.id, e.id, ph.id, { mime: 'image/jpeg', dataBase64: Buffer.from('<html>').toString('base64') }, manager.id, ['MANAGER'])).rejects.toThrow();
    // only the maker or the manager uploads
    await expect(expenses.attachFile(b.id, e.id, inv.id, { mime: 'application/pdf', dataBase64: invoice.toString('base64') }, board.id, ['BOARD'])).rejects.toThrow('ثبت‌کننده');

    const after = await expenses.attachFile(b.id, e.id, inv.id, { mime: 'application/pdf', dataBase64: invoice.toString('base64') }, manager.id, ['MANAGER']);
    expect(after.evidence[0]).toMatchObject({ mime: 'application/pdf', size: invoice.length });
    await expect(expenses.attachFile(b.id, e.id, inv.id, { mime: 'application/pdf', dataBase64: invoice.toString('base64') }, manager.id, ['MANAGER'])).rejects.toThrow('قبلاً');
    await expenses.attachFile(b.id, e.id, ph.id, { mime: 'image/jpeg', dataBase64: photo.toString('base64') }, manager.id, ['MANAGER']);
    expect((await expenses.file(b.id, e.id, ph.id)).bytes.equals(photo)).toBe(true);
    // stored files are final, like the evidence. Assert the intended trigger message,
    // not merely any database error (the old trigger referenced OLD.id, which EvidenceFile lacks).
    await expect(prisma.evidenceFile.update({ where: { evidenceId: inv.id }, data: { mime: 'image/png' } })).rejects.toThrow(/append-only/);
    await expect(prisma.evidenceFile.delete({ where: { evidenceId: inv.id } })).rejects.toThrow(/append-only/);
    // not reachable through another building
    const other = await prisma.building.create({ data: { slug: `doc2-${t}`, name: 'دیگری' } });
    await expect(expenses.file(other.id, e.id, ph.id)).rejects.toThrow();

    // approved and posted in the month; once the month closes, the owner sees the papers under the operating line
    await expenses.decide(b.id, e.id, board.id, ['BOARD'], 'APPROVED');
    await periods.close(b.id, 1406, 2, accountant.id);
    await periods.publish(b.id, 1406, 2, accountant.id);
    const [st] = await statements.mine(owner.id);
    const op = (st.lines as { fund?: string; docs: { evidenceId: string; mime: string | null; expenseTitle: string }[] }[]).find((l) => l.fund === 'OPERATING')!;
    const rs = (st.lines as { fund?: string; docs: unknown[] }[]).find((l) => l.fund === 'RESERVE')!;
    expect(op.docs.map((d) => d.evidenceId)).toEqual([inv.id, ph.id]);
    expect(op.docs[0]).toMatchObject({ mime: 'application/pdf', expenseTitle: 'تعمیر در' });
    expect(rs.docs).toEqual([]);
  });
});
