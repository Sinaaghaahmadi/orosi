/**
 * Example Tower fixture (prompt-3 canonical dataset). Run: pnpm --filter api prisma:seed
 * Idempotent: skips if the building already exists.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createHash } from 'node:crypto';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: (process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL)! }) });

function canonical(v: unknown) {
  return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
}
function chain(prev: string | null, payload: unknown) {
  return createHash('sha256').update(`${prev ?? ''}|${canonical(payload)}`).digest('hex');
}

async function main() {
  const existing = await prisma.building.findUnique({ where: { slug: 'example-tower' } });
  if (existing) {
    console.log('seed: example-tower already exists, skipping');
    return;
  }

  const building = await prisma.building.create({
    data: { slug: 'example-tower', name: 'برج نمونه', nameEn: 'Example Tower', bankName: 'بانک نمونه', ibanMasked: 'IR•• •••• •••• •••• •••• 4417', orosiHourDay: 6 },
  });

  // 16 floors × 4 units; unit 1204 is 210 m²
  const units: { number: string; floor: number; areaM2: string }[] = [];
  for (let f = 1; f <= 16; f++) {
    for (let u = 1; u <= 4; u++) {
      const number = `${String(f).padStart(2, '0')}${String(u).padStart(2, '0')}`;
      const area = number === '1204' ? '210.00' : u % 2 === 0 ? '165.00' : f >= 15 ? '340.00' : '210.00';
      units.push({ number, floor: f, areaM2: area });
    }
  }
  await prisma.unit.createMany({ data: units.map((u) => ({ ...u, buildingId: building.id })) });
  const unitRows = await prisma.unit.findMany({ where: { buildingId: building.id } });
  const byNumber = (n: string) => unitRows.find((u) => u.number === n)!;

  const people = [
    { phone: '+989120000001', displayName: 'نیلوفر آزمون', role: 'OWNER' as const, unit: '1204' },
    { phone: '+989120000002', displayName: 'شیرین نمونه', role: 'MANAGER' as const },
    { phone: '+989120000003', displayName: 'رضا آزمون', role: 'ACCOUNTANT' as const },
    { phone: '+989120000004', displayName: 'فرهاد آزمون', role: 'BOARD' as const },
    { phone: '+989120000005', displayName: 'سیما نمونه', role: 'BOARD' as const },
    { phone: '+989120000006', displayName: 'کامران آزمون', role: 'BOARD' as const },
    { phone: '+989120000009', displayName: 'ادمین ارسی', role: 'ADMIN' as const },
  ];
  const users: Record<string, string> = {};
  for (const p of people) {
    const u = await prisma.user.create({ data: { phone: p.phone, displayName: p.displayName } });
    users[p.role + (p.unit ?? '')] = u.id;
    await prisma.membership.create({ data: { userId: u.id, buildingId: building.id, role: p.role, unitId: p.unit ? byNumber(p.unit).id : null } });
  }

  // periods: Aban 1405 (to be closed), Azar 1405 open
  const aban = await prisma.fiscalPeriod.create({ data: { buildingId: building.id, year: 1405, month: 8 } });
  const azar = await prisma.fiscalPeriod.create({ data: { buildingId: building.id, year: 1405, month: 9 } });

  let seq = 0;
  let prevHash: string | null = null;
  const post = async (periodId: string, kind: 'OPENING' | 'CHARGE' | 'PAYMENT' | 'EXPENSE', memo: string, lines: { fund: 'OPERATING' | 'RESERVE' | 'SPECIAL'; account: string; unitId?: string; debitRial?: bigint; creditRial?: bigint }[], createdById: string) => {
    seq += 1;
    const l = lines.map((x) => ({ fund: x.fund, account: x.account, unitId: x.unitId ?? null, debitRial: (x.debitRial ?? 0n).toString(), creditRial: (x.creditRial ?? 0n).toString() }));
    const hash = chain(prevHash, { buildingId: building.id, periodId, seq, kind, memo, lines: l, reversesId: null });
    const e = await prisma.journalEntry.create({ data: { buildingId: building.id, periodId, seq, kind, memo, createdById, prevHash, hash, lines: { create: l } } });
    prevHash = hash;
    return e;
  };

  const acc = users.ACCOUNTANT;
  // opening balances (rials): operating 385,550,000 toman; reserve 2.41B toman; special 95M toman
  await post(aban.id, 'OPENING', 'مانده‌ی آغاز · مهر ۱۴۰۵', [
    { fund: 'OPERATING', account: 'bank', debitRial: 3_855_500_000n },
    { fund: 'OPERATING', account: 'equity:opening', creditRial: 3_855_500_000n },
    { fund: 'RESERVE', account: 'bank', debitRial: 24_100_000_000n },
    { fund: 'RESERVE', account: 'equity:opening', creditRial: 24_100_000_000n },
    { fund: 'SPECIAL', account: 'bank', debitRial: 950_000_000n },
    { fund: 'SPECIAL', account: 'equity:opening', creditRial: 950_000_000n },
  ], acc);

  // Aban charges: unit 1204 → 3,150,000 + 1,200,000 + 500,000 toman (operating share incl. lift = 3,650,000; reserve 1,200,000)
  const areaTotal = unitRows.reduce((a, u) => a + Number(u.areaM2), 0);
  const operatingTotalRial = 36_500_000n * BigInt(Math.round(areaTotal / 210)); // scaled so a 210 m² unit ≈ 3,650,000 toman
  for (const u of unitRows) {
    // whole tomans: compute the share in tomans, then ×10 (same rule as ChargesService)
    const shareToman = ((operatingTotalRial / 10n) * BigInt(Math.round(Number(u.areaM2) * 100))) / BigInt(Math.round(areaTotal * 100));
    const opShare = u.number === '1204' ? 36_500_000n : shareToman * 10n;
    await post(aban.id, 'CHARGE', `شارژ واحد ${u.number}`, [
      { fund: 'OPERATING', account: 'receivable', unitId: u.id, debitRial: opShare },
      { fund: 'OPERATING', account: 'charges', creditRial: opShare },
      { fund: 'RESERVE', account: 'receivable', unitId: u.id, debitRial: 12_000_000n },
      { fund: 'RESERVE', account: 'contributions', creditRial: 12_000_000n },
    ], users.MANAGER);
  }

  // 59 of 64 units pay Aban in full (92%)
  const paid = unitRows.slice(0, 59);
  for (const u of paid) {
    const lines = await prisma.journalLine.findMany({ where: { unitId: u.id, account: 'receivable' } });
    const op = lines.filter((l) => l.fund === 'OPERATING').reduce((a, l) => a + BigInt(l.debitRial.toString()), 0n);
    const rs = lines.filter((l) => l.fund === 'RESERVE').reduce((a, l) => a + BigInt(l.debitRial.toString()), 0n);
    await post(aban.id, 'PAYMENT', `پرداخت شارژ آبان · واحد ${u.number} · ${String(84219000 + Number(u.number)).padStart(8, '0')}`, [
      { fund: 'OPERATING', account: 'bank', debitRial: op },
      { fund: 'OPERATING', account: 'receivable', unitId: u.id, creditRial: op },
      { fund: 'RESERVE', account: 'bank', debitRial: rs },
      { fund: 'RESERVE', account: 'receivable', unitId: u.id, creditRial: rs },
    ], acc);
  }

  // close Aban: hash + statements, published at Orosi Hour
  const abanEntries = await prisma.journalEntry.findMany({ where: { periodId: aban.id }, orderBy: { seq: 'asc' }, include: { lines: true } });
  const periodHash = createHash('sha256').update(abanEntries.map((e) => e.hash).join('|')).digest('hex');
  const dueDate = new Date(Date.UTC(2026, 11, 6)); // 15 Azar 1405
  for (const u of unitRows) {
    const charge = abanEntries.filter((e) => e.kind === 'CHARGE').flatMap((e) => e.lines).filter((l) => l.unitId === u.id && l.account === 'receivable');
    const op = charge.filter((l) => l.fund === 'OPERATING').reduce((a, l) => a + BigInt(l.debitRial.toString()), 0n);
    const rs = charge.filter((l) => l.fund === 'RESERVE').reduce((a, l) => a + BigInt(l.debitRial.toString()), 0n);
    const total = op + rs;
    const lines = u.number === '1204'
      ? [
          { label: 'سهم هزینه‌های جاری', basis: 'بر اساس متراژ ۲۱۰ م²', amountRial: '31500000', evidenceCount: 2 },
          { label: 'سهم صندوق ذخیره', basis: 'طبق مصوبه‌ی مجمع', amountRial: '12000000', evidenceCount: 1 },
          { label: 'سرویس آسانسور', basis: 'تقسیم مساوی', amountRial: '5000000', evidenceCount: 1 },
        ]
      : [
          { label: 'سهم هزینه‌های جاری', basis: `بر اساس متراژ ${u.areaM2.toString()} م²`, amountRial: op.toString(), evidenceCount: 2 },
          { label: 'سهم صندوق ذخیره', basis: 'طبق مصوبه‌ی مجمع', amountRial: rs.toString(), evidenceCount: 1 },
        ];
    const isPaid = paid.some((p) => p.id === u.id);
    await prisma.statement.create({ data: { buildingId: building.id, periodId: aban.id, unitId: u.id, amountRial: total.toString(), dueDate, status: isPaid ? 'PAID' : 'DUE', lines, hash: chain(periodHash, { unit: u.id, total: total.toString() }) } });
  }
  await prisma.fiscalPeriod.update({ where: { id: aban.id }, data: { status: 'CLOSED', closedAt: new Date(Date.UTC(2026, 10, 26, 9, 0)), closedById: acc, hash: periodHash, publishedAt: new Date(Date.UTC(2026, 10, 27, 5, 30)) } });

  // pending expense in Azar: water-pump repair, 180M toman, band C, 1 of 2 approvals
  const exp = await prisma.expense.create({
    data: {
      buildingId: building.id, title: 'تعمیر پمپ آب‌رسانی', vendor: 'شرکت تأسیسات نمونه', category: 'maintenance', fund: 'OPERATING', amountRial: '1800000000', band: 'C', makerId: users.MANAGER,
      evidence: { create: [
        { kind: 'INVOICE', fileKey: 'seed/pump-invoice.pdf', sha256: createHash('sha256').update('invoice').digest('hex') },
        { kind: 'PHOTO', fileKey: 'seed/pump-1.jpg', sha256: createHash('sha256').update('photo1').digest('hex') },
        { kind: 'PHOTO', fileKey: 'seed/pump-2.jpg', sha256: createHash('sha256').update('photo2').digest('hex') },
        { kind: 'QUOTE', fileKey: 'seed/quote-nemooneh.pdf', sha256: createHash('sha256').update('q1').digest('hex') },
        { kind: 'QUOTE', fileKey: 'seed/quote-azmoon.pdf', sha256: createHash('sha256').update('q2').digest('hex') },
      ] },
    },
  });
  await prisma.approval.create({ data: { expenseId: exp.id, approverId: users.BOARD, decision: 'APPROVED' } });

  console.log(`seed: ${building.name} · ${unitRows.length} units · Aban closed (${abanEntries.length} entries) · Azar open (${azar.id})`);
  console.log('sign in (dev OTP = OTP_DEV_CODE):');
  for (const p of people) console.log(`  ${p.role.padEnd(10)} ${p.phone}  ${p.displayName}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
