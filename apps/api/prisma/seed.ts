/**
 * Example Tower fixture (prompt-3 canonical dataset). Run: pnpm --filter api prisma:seed
 * Idempotent: skips if the building already exists.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: (process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL)! }, process.env.VERCEL_ENV === 'preview' && process.env.PLATFORM_QA === 'isolated' ? { schema: 'orosi_qa_26' } : undefined) });

function canonical(v: unknown) {
  return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
}
/** Sample documents (invoices, photos, a bank receipt, a contract) rendered once and kept beside the seed. */
const SEED_MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
function seedFile(name: string) {
  const bytes = readFileSync(new URL(`./seed-files/${name}`, import.meta.url));
  return { name, mime: SEED_MIME[name.split('.').pop()!], bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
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
  const units: { number: string; floor: number; areaM2: string; block: string }[] = [];
  for (let f = 1; f <= 16; f++) {
    for (let u = 1; u <= 4; u++) {
      const number = `${String(f).padStart(2, '0')}${String(u).padStart(2, '0')}`;
      const area = number === '1204' ? '210.00' : u % 2 === 0 ? '165.00' : f >= 15 ? '340.00' : '210.00';
      units.push({ number, floor: f, areaM2: area, block: f <= 8 ? 'الف' : 'ب' });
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
    { phone: '+989120000007', displayName: 'حسن سرایدار', role: 'STAFF' as const },
    { phone: '+989120000008', displayName: 'آرش نمونه', role: 'TENANT' as const, unit: '0802' },
    { phone: '+989120000009', displayName: 'ادمین ارسی', role: 'ADMIN' as const },
    { phone: '+989120000010', displayName: 'مریم لابی‌من', role: 'LOBBY' as const },
    { phone: '+989120000011', displayName: 'مهدی تکنسین', role: 'TECHNICIAN' as const },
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

  // Aban spending, approved and posted, each with its papers: what residents see behind their statement lines
  const spend = async (d: { title: string; vendor: string; category: string; fund: 'OPERATING' | 'RESERVE'; amountRial: bigint; approver: string; files: [('INVOICE' | 'QUOTE' | 'PHOTO' | 'MINUTES' | 'OTHER'), string][]; daysAgo: number }) => {
    const entry = await post(aban.id, 'EXPENSE', `${d.title} · ${d.vendor}`, [
      { fund: d.fund, account: `expense:${d.category}`, debitRial: d.amountRial },
      { fund: d.fund, account: 'bank', creditRial: d.amountRial },
    ], d.approver);
    const at = new Date(Date.UTC(2026, 10, 25) - d.daysAgo * 24 * 3600_000);
    const e = await prisma.expense.create({ data: { buildingId: building.id, title: d.title, vendor: d.vendor, category: d.category, fund: d.fund, amountRial: d.amountRial.toString(), band: 'A', status: 'POSTED', makerId: users.MANAGER, entryId: entry.id, createdAt: at } });
    for (const [kind, name] of d.files) {
      const f = seedFile(name);
      const v = await prisma.evidence.create({ data: { expenseId: e.id, kind, fileKey: `seed/${name}`, sha256: f.sha256, createdAt: at } });
      await prisma.evidenceFile.create({ data: { evidenceId: v.id, mime: f.mime, bytes: new Uint8Array(f.bytes), size: f.bytes.length, uploadedById: users.MANAGER, createdAt: at } });
    }
    await prisma.approval.create({ data: { expenseId: e.id, approverId: d.approver, decision: 'APPROVED', createdAt: new Date(at.getTime() + 5 * 3600_000) } });
  };
  await spend({ title: 'خرید مواد شوینده و نظافت', vendor: 'فروشگاه شوینده‌های پاک', category: 'cleaning', fund: 'OPERATING', amountRial: 83_200_000n, approver: users.BOARD, files: [['INVOICE', 'cleaning-aban-invoice.pdf']], daysAgo: 13 });
  await spend({ title: 'رنگ‌آمیزی لابی', vendor: 'کارگاه نقاشی نمونه', category: 'maintenance', fund: 'RESERVE', amountRial: 180_000_000n, approver: users.BOARD, files: [['INVOICE', 'lobby-paint-invoice.jpg']], daysAgo: 5 });
  await spend({ title: 'سرویس ماهانهٔ آسانسورها · آبان', vendor: 'آسانسور نمونه', category: 'elevator', fund: 'OPERATING', amountRial: 180_000_000n, approver: users.BOARD, files: [['INVOICE', 'lift-aban-invoice.jpg'], ['MINUTES', 'lift-aban-report.pdf']], daysAgo: 0 });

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
          { label: 'سهم هزینه‌های جاری', basis: 'بر اساس متراژ ۲۱۰ م²', amountRial: '31500000', fund: 'OPERATING' },
          { label: 'سهم صندوق ذخیره', basis: 'طبق مصوبه‌ی مجمع', amountRial: '12000000', fund: 'RESERVE' },
          { label: 'سرویس آسانسور', basis: 'تقسیم مساوی', amountRial: '5000000', fund: 'OPERATING', category: 'elevator' },
        ]
      : [
          { label: 'سهم هزینه‌های جاری', basis: `بر اساس متراژ ${u.areaM2.toString()} م²`, amountRial: op.toString(), fund: 'OPERATING' },
          { label: 'سهم صندوق ذخیره', basis: 'طبق مصوبه‌ی مجمع', amountRial: rs.toString(), fund: 'RESERVE' },
        ];
    const isPaid = paid.some((p) => p.id === u.id);
    await prisma.statement.create({ data: { buildingId: building.id, periodId: aban.id, unitId: u.id, amountRial: total.toString(), dueDate, status: isPaid ? 'PAID' : 'DUE', lines, hash: chain(periodHash, { unit: u.id, total: total.toString() }) } });
  }
  await prisma.fiscalPeriod.update({ where: { id: aban.id }, data: { status: 'CLOSED', closedAt: new Date(Date.UTC(2026, 10, 26, 9, 0)), closedById: acc, hash: periodHash, publishedAt: new Date(Date.UTC(2026, 10, 27, 5, 30)) } });

  // pending expense in Azar: water-pump repair, 180M toman, band C, 1 of 2 approvals
  const pumpFiles = ([['INVOICE', 'pump-invoice.pdf'], ['PHOTO', 'pump-1.jpg'], ['PHOTO', 'pump-2.jpg'], ['QUOTE', 'quote-nemooneh.pdf'], ['QUOTE', 'quote-azmoon.jpg']] as const).map(([k, n]) => [k, seedFile(n)] as const);
  const exp = await prisma.expense.create({
    data: {
      buildingId: building.id, title: 'تعمیر پمپ آب‌رسانی', vendor: 'شرکت تأسیسات نمونه', category: 'maintenance', fund: 'OPERATING', amountRial: '1800000000', band: 'C', makerId: users.MANAGER,
      evidence: { create: pumpFiles.map(([kind, f]) => ({ kind, fileKey: `seed/${f.name}`, sha256: f.sha256, file: { create: { mime: f.mime, bytes: new Uint8Array(f.bytes), size: f.bytes.length, uploadedById: users.MANAGER } } })) },
    },
  });
  await prisma.approval.create({ data: { expenseId: exp.id, approverId: users.BOARD, decision: 'APPROVED' } });

  // care desk: a few requests in different states, and two plans
  const H = 3600_000;
  const now = Date.now();
  const req = async (
    n: number,
    d: { kind: 'REPAIR' | 'CLEANING' | 'OTHER'; category: string; scope: 'UNIT' | 'COMMON'; unit?: string; location?: string; title: string; body?: string; priority: 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW'; hoursAgo: number; by: string },
    steps: { kind: string; status?: 'REVIEWING' | 'ASSIGNED' | 'DONE' | 'CLOSED'; note?: string; by?: string; hoursAgo: number }[] = [],
    extra: Record<string, unknown> = {},
  ) => {
    const created = new Date(now - d.hoursAgo * H);
    const sla = { URGENT: 4, HIGH: 24, NORMAL: 72, LOW: 168 }[d.priority];
    const last = [...steps].reverse().find((x) => x.status)?.status ?? 'RECEIVED';
    const r = await prisma.serviceRequest.create({
      data: {
        buildingId: building.id, number: n, kind: d.kind, category: d.category, scope: d.scope, unitId: d.unit ? byNumber(d.unit).id : null, location: d.location ?? null,
        title: d.title, body: d.body ?? null, priority: d.priority, status: last, dueAt: new Date(created.getTime() + sla * H), requesterId: d.by, createdAt: created, ...extra,
      },
    });
    await prisma.requestEvent.create({ data: { requestId: r.id, actorId: d.by, kind: 'created', status: 'RECEIVED', createdAt: created } });
    for (const st of steps) await prisma.requestEvent.create({ data: { requestId: r.id, actorId: st.by ?? users.MANAGER, kind: st.kind, status: st.status ?? null, note: st.note ?? null, createdAt: new Date(now - st.hoursAgo * H) } });
    return r;
  };
  const owner = users.OWNER1204, tenant = users.TENANT0802, staff = users.STAFF;
  await req(1001, { kind: 'REPAIR', category: 'plumbing', scope: 'UNIT', unit: '1204', title: 'چکهٔ شیر آب آشپزخانه', body: 'از دیشب قطره‌قطره می‌چکد، زیر سینک خیس شده.', priority: 'HIGH', hoursAgo: 30, by: owner },
    [{ kind: 'status', status: 'REVIEWING', hoursAgo: 28 }, { kind: 'assign', status: 'ASSIGNED', note: 'حسن سرایدار · فردا ساعت ۱۰', hoursAgo: 27 }], { assigneeId: staff, entryAllowed: true, visitWindow: 'صبح‌ها تا ساعت ۱۲' });
  const lobby = await req(1002, { kind: 'REPAIR', category: 'elevator', scope: 'COMMON', location: 'آسانسور شمالی', title: 'آسانسور شمالی بین طبقه‌ها می‌ایستد', priority: 'URGENT', hoursAgo: 6, by: tenant },
    [{ kind: 'status', status: 'REVIEWING', hoursAgo: 5 }, { kind: 'assign', status: 'ASSIGNED', note: 'آسانسور پارس', hoursAgo: 5 }], { contractor: 'آسانسور پارس', contractorPhone: '02188000000' });
  await prisma.requestFollower.create({ data: { requestId: lobby.id, userId: owner, unitId: byNumber('1204').id } });
  await prisma.requestEvent.create({ data: { requestId: lobby.id, actorId: owner, kind: 'follow', createdAt: new Date(now - 4 * H) } });
  await req(1003, { kind: 'CLEANING', category: 'parking', scope: 'COMMON', location: 'پارکینگ طبقهٔ ۱-', title: 'لکهٔ روغن کنار ستون ۸', priority: 'LOW', hoursAgo: 50, by: owner },
    [{ kind: 'assign', status: 'ASSIGNED', note: 'حسن سرایدار', hoursAgo: 48 }, { kind: 'status', status: 'DONE', note: 'با پودر جاذب تمیز شد', by: staff, hoursAgo: 20 }], { assigneeId: staff, doneAt: new Date(now - 20 * H) });
  await req(1004, { kind: 'REPAIR', category: 'electrical', scope: 'COMMON', location: 'راه‌پلهٔ طبقهٔ ۸', title: 'لامپ راه‌پله سوخته', priority: 'NORMAL', hoursAgo: 120, by: tenant },
    [{ kind: 'assign', status: 'ASSIGNED', note: 'حسن سرایدار', hoursAgo: 110 }, { kind: 'status', status: 'DONE', by: staff, hoursAgo: 100 }, { kind: 'rate', status: 'CLOSED', note: '5/5 · سریع بود، ممنون', by: tenant, hoursAgo: 96 }],
    { assigneeId: staff, doneAt: new Date(now - 100 * H), closedAt: new Date(now - 96 * H), rating: 5, feedback: 'سریع بود، ممنون' });
  await req(1006, { kind: 'REPAIR', category: 'electrical', scope: 'COMMON', location: 'پارکینگ طبقهٔ ۲-', title: 'سه چراغ پارکینگ چشمک می‌زنند', priority: 'HIGH', hoursAgo: 3, by: owner },
    [{ kind: 'status', status: 'REVIEWING', hoursAgo: 2.5 }, { kind: 'assign', status: 'ASSIGNED', note: 'مهدی تکنسین · امروز عصر', hoursAgo: 2 }], { assigneeId: users.TECHNICIAN });
  await req(1005, { kind: 'OTHER', category: 'noise', scope: 'COMMON', location: 'حیاط', title: 'سروصدای کارگاه ساختمانی همسایه بعد از ساعت ۱۰ شب', priority: 'NORMAL', hoursAgo: 80, by: tenant });
  const damp = await req(1007, { kind: 'REPAIR', category: 'plumbing', scope: 'COMMON', location: 'راهروی طبقهٔ ۱۲', title: 'لکهٔ نم روی سقف راهرو', body: 'از دو روز پیش بزرگ‌تر شده؛ احتمالاً از لوله‌های طبقهٔ ۱۳ است.', priority: 'NORMAL', hoursAgo: 9, by: owner });
  { const f = seedFile('leak-photo.jpg'); await prisma.requestPhoto.create({ data: { requestId: damp.id, mime: f.mime, bytes: new Uint8Array(f.bytes), sha256: f.sha256, uploadedById: owner, createdAt: new Date(now - 9 * H) } }); }
  const day = 86_400_000;
  await prisma.maintenancePlan.createMany({
    data: [
      { buildingId: building.id, title: 'نظافت هفتگی لابی و آسانسورها', kind: 'CLEANING', category: 'common', location: 'لابی', everyDays: 7, nextDueAt: new Date(now + 2 * day), assigneeId: staff, createdById: users.MANAGER },
      { buildingId: building.id, title: 'سرویس ماهانهٔ آسانسورها', kind: 'REPAIR', category: 'elevator', location: 'آسانسورها', everyDays: 30, nextDueAt: new Date(now + 11 * day), contractor: 'آسانسور پارس', createdById: users.MANAGER },
      { buildingId: building.id, title: 'سم‌پاشی فصلی', kind: 'CLEANING', category: 'pest', location: 'پارکینگ و موتورخانه', everyDays: 90, nextDueAt: new Date(now + 40 * day), createdById: users.MANAGER },
    ],
  });

  // «تالار»: four spaces and a few bookings around today
  const OFF = 210 * 60_000;
  const tDate = (t: number) => new Date(t + OFF).toISOString().slice(0, 10);
  const tAt = (days: number, hh: number, mm = 0) => { const [y, m, d] = tDate(now + days * day).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d) + (hh * 60 + mm) * 60_000 - OFF); };
  const week = (from: string, to: string, audience = 'ALL', days = [0, 1, 2, 3, 4, 5, 6]) => days.map((d) => ({ day: d, from, to, audience }));
  const pool = await prisma.facility.create({ data: {
    buildingId: building.id, name: 'استخر و جکوزی', kind: 'POOL', mode: 'SHARED', capacity: 12, slotMinutes: 90, advanceDays: 7, cancelHours: 6, weeklyCap: 3, maxGuests: 1, checkIn: true, debtGate: true, strikeLimit: 3,
    hours: [...week('08:00', '12:30', 'WOMEN', [0, 1, 2, 3, 4]), ...week('17:00', '23:00', 'MEN', [0, 1, 2, 3, 4]), ...week('10:00', '19:00', 'FAMILY', [5, 6])],
    rules: 'دوش گرفتن پیش از ورود الزامی است.\nکودکان زیر ۱۲ سال فقط با همراه.\nخوردن و آشامیدن کنار استخر ممنوع است.\nهر واحد حداکثر یک مهمان همراه.',
  } });
  const hall = await prisma.facility.create({ data: {
    buildingId: building.id, name: 'سالن اجتماعات', kind: 'HALL', mode: 'EXCLUSIVE', capacity: 60, slotMinutes: 240, advanceDays: 30, cancelHours: 48, maxGuests: 59, needsApproval: true, feeRial: '10000000', depositRial: '50000000',
    hours: week('10:00', '22:00'), rules: 'سالن تا پایان سانس تمیز تحویل شود.\nپخش موسیقی بعد از ساعت ۲۲ ممنوع است.\nخسارت احتمالی از ودیعه کم می‌شود.',
  } });
  const gym = await prisma.facility.create({ data: { buildingId: building.id, name: 'باشگاه', kind: 'GYM', mode: 'SHARED', capacity: 8, slotMinutes: 60, advanceDays: 3, cancelHours: 2, hours: week('06:00', '23:00') } });
  await prisma.facility.create({ data: { buildingId: building.id, name: 'باربیکیو پشت‌بام', kind: 'BBQ', mode: 'EXCLUSIVE', capacity: 15, slotMinutes: 180, advanceDays: 14, cancelHours: 24, maxGuests: 14, depositRial: '20000000', hours: week('16:00', '24:00', 'ALL', [4, 5, 6]) } });
  await prisma.facilityClosure.create({ data: { facilityId: gym.id, startAt: tAt(2, 0), endAt: tAt(3, 0), reason: 'سرویس دستگاه‌های تردمیل', createdById: users.MANAGER } });
  const bk = async (f: { id: string }, unit: string, user: string, startAt: Date, mins: number, status: 'CONFIRMED' | 'PENDING' | 'ATTENDED' | 'NO_SHOW' | 'WAITLIST', extra: Record<string, unknown> = {}) => {
    const b = await prisma.booking.create({ data: { buildingId: building.id, facilityId: f.id, unitId: byNumber(unit).id, userId: user, startAt, endAt: new Date(startAt.getTime() + mins * 60_000), status, rulesVersion: 1, people: 1, ...extra } });
    await prisma.bookingEvent.create({ data: { bookingId: b.id, actorId: user, kind: 'created', status } });
    return b;
  };
  // tomorrow's evening pool session: nearly full, owner 1204 in it
  const poolDay = [0, 1, 2, 3, 4].includes((new Date(tDate(now + day)).getUTCDay() + 1) % 7) ? 1 : 2;
  await bk(pool, '1204', owner, tAt(poolDay, 18, 30), 90, 'CONFIRMED', { people: 2, audience: 'MEN' });
  const others = await prisma.unit.findMany({ where: { buildingId: building.id, number: { in: ['0301', '0402', '0703', '0904', '1101'] } } });
  for (const [i, u] of others.entries()) {
    const m = await prisma.user.create({ data: { phone: `+98912100000${i}`, displayName: `ساکن ${u.number}` } });
    await prisma.membership.create({ data: { userId: m.id, buildingId: building.id, role: 'OWNER', unitId: u.id } });
    await bk(pool, u.number, m.id, tAt(poolDay, 18, 30), 90, 'CONFIRMED', { people: 2, audience: 'MEN' });
    await bk(gym, u.number, m.id, tAt(-((i % 5) + 1), 7 + i), 60, i === 3 ? 'NO_SHOW' : 'ATTENDED');
  }
  // a month of use, and today's sessions for the desk
  const residents = await prisma.membership.findMany({ where: { buildingId: building.id, role: { in: ['OWNER', 'TENANT'] }, unitId: { not: null } }, select: { userId: true, unit: { select: { number: true } } } });
  for (let d = 1; d <= 30; d++) {
    for (let k = 0; k < 3; k++) {
      const r = residents[(d * 3 + k) % residents.length];
      const wd = (new Date(tDate(now - d * day)).getUTCDay() + 1) % 7;
      const poolAt = wd <= 4 ? tAt(-d, k === 0 ? 8 : 17 + (k - 1) * 1.5 | 0, k === 2 ? 30 : 0) : tAt(-d, 10 + k * 3, 0);
      await bk(pool, r.unit!.number, r.userId, poolAt, 90, (d + k) % 9 === 0 ? 'NO_SHOW' : 'ATTENDED', { people: 1 + ((d + k) % 2), audience: wd <= 4 ? (k === 0 ? 'WOMEN' : 'MEN') : 'FAMILY' });
      await bk(gym, r.unit!.number, r.userId, tAt(-d, 7 + k * 5), 60, 'ATTENDED');
    }
  }
  const todayAt = (hh: number, mm = 0) => tAt(0, hh, mm);
  const wd0 = (new Date(tDate(now)).getUTCDay() + 1) % 7;
  for (const [i, r] of residents.slice(0, 4).entries()) {
    if (wd0 <= 4) await bk(pool, r.unit!.number, r.userId, todayAt(i < 2 ? 17 : 18, i < 2 ? 0 : 30), 90, 'CONFIRMED', { people: 1 + (i % 2), audience: 'MEN' });
    await bk(gym, r.unit!.number, r.userId, todayAt(19 + i), 60, 'CONFIRMED');
  }

  await bk(hall, '0802', tenant, tAt(9, 18), 240, 'PENDING', { people: 35, feeRial: '10000000', depositRial: '50000000', note: 'جشن تولد دخترم' });
  await bk(hall, '1204', owner, tAt(-2, 14), 240, 'ATTENDED', { people: 25, feeRial: '10000000', depositRial: '50000000' });

  // «لابی‌من»: packages, visitors, standing passes, unit notes, the shift log, a notice and the inbox
  const desk = users.LOBBY;
  const fa = (s: string) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  const code = (i: number) => String(1000 + ((i * 7919) % 9000));
  const pkg = async (i: number, unit: string, hoursAgo: number, d: Record<string, unknown> = {}) =>
    prisma.package.create({ data: { buildingId: building.id, unitId: byNumber(unit).id, number: 100 + i, code: code(i), receivedById: desk, createdAt: new Date(now - hoursAgo * H), ...d } });
  await pkg(1, '1204', 1.5, { carrier: 'دیجی‌کالا', description: 'کارتن متوسط', shelf: 'A3' });
  await pkg(2, '0802', 0.5, { carrier: 'پیک رستوران', description: 'غذا', shelf: 'یخچال', perishable: true });
  await pkg(3, '0301', 60, { carrier: 'پست', description: 'پاکت نامه', shelf: 'B1', remindedAt: new Date(now - 12 * H) });
  await pkg(4, '1101', 5, { carrier: 'تیپاکس', description: 'کارتن بزرگ', shelf: 'کف انبار' });
  await pkg(5, '1204', 30, { carrier: 'اسنپ‌باکس', description: 'بستهٔ کوچک', status: 'PICKED_UP', pickedUpAt: new Date(now - 26 * H), pickedUpBy: 'نیلوفر آزمون', handedById: desk });
  await prisma.visit.createMany({ data: [
    { buildingId: building.id, unitId: byNumber('0802').id, name: 'آقای کریمی', kind: 'GUEST', status: 'ASKING', createdById: desk, askedAt: new Date(now - 2 * 60_000), createdAt: new Date(now - 2 * 60_000) },
    { buildingId: building.id, unitId: byNumber('1204').id, name: 'خاله مریم', phone: '09121112233', kind: 'GUEST', status: 'EXPECTED', expectedOn: tDate(now), note: 'با ماشین می‌آید؛ پارکینگ مهمان', createdById: owner },
    { buildingId: building.id, unitId: byNumber('0703').id, name: 'تعمیرکار کولر', kind: 'SERVICE', status: 'ADMITTED', createdById: desk, askedAt: new Date(now - 90 * 60_000), answer: 'ADMIT', answeredAt: new Date(now - 88 * 60_000), arrivedAt: new Date(now - 88 * 60_000), createdAt: new Date(now - 90 * 60_000) },
    { buildingId: building.id, unitId: byNumber('0402').id, name: 'پیک فروشگاه', kind: 'DELIVERY', status: 'TURNED_AWAY', createdById: desk, askedAt: new Date(now - 3 * H), answer: 'DECLINE', answerNote: 'سفارشی نداشتیم', answeredAt: new Date(now - 3 * H), createdAt: new Date(now - 3 * H) },
  ] });
  await prisma.visitorPass.createMany({ data: [
    { buildingId: building.id, unitId: byNumber('1204').id, name: 'فاطمه خانم (نظافت)', days: [wd0, (wd0 + 3) % 7], from: '09:00', to: '14:00', note: 'کلید را از لابی بگیرد', createdById: owner },
    { buildingId: building.id, unitId: byNumber('1204').id, name: 'معلم پیانو', days: [(wd0 + 1) % 7], from: '17:00', to: '19:00', createdById: owner },
  ] });
  await prisma.deskNote.create({ data: { unitId: byNumber('1204').id, text: 'مرسوله‌ها را نگه دارید، شب‌ها خودم می‌گیرم.', quietFrom: '14:00', quietTo: '16:00', holdPackages: true, updatedById: owner } });
  await prisma.deskNote.create({ data: { unitId: byNumber('0802').id, text: 'زنگ واحد خراب است؛ فقط از اپ خبر دهید.', holdPackages: true, updatedById: tenant } });
  await prisma.shiftNote.createMany({ data: [
    { buildingId: building.id, authorId: staff, kind: 'handover', text: 'تحویل شیفت شب: کلید موتورخانه پیش نگهبانی است. درِ پارکینگ ۲- کمی دیر بسته می‌شود.', createdAt: new Date(now - 9 * H) },
    { buildingId: building.id, authorId: desk, kind: 'incident', text: 'آب از سقف پارکینگ کنار ستون ۸ چکه می‌کند؛ به مدیر خبر دادم.', createdAt: new Date(now - 4 * H) },
    { buildingId: building.id, authorId: desk, kind: 'note', text: 'تیپاکس واحد ۱۱۰۱ بزرگ است؛ کف انبار گذاشته شد.', createdAt: new Date(now - 5 * H) },
  ] });
  const blockA = unitRows.filter((u) => u.floor <= 8).map((u) => u.id);
  const notice = await prisma.notice.create({ data: { buildingId: building.id, authorId: desk, title: 'قطعی آب بلوک الف، فردا ۹ تا ۱۲', body: 'برای تعویض شیر اصلی، آب بلوک الف فردا از ساعت ۹ تا ۱۲ قطع است.', audience: { blocks: ['الف'] }, recipients: 0, createdAt: new Date(now - 6 * H) } });
  const inA = await prisma.membership.findMany({ where: { buildingId: building.id, unitId: { in: blockA }, role: { in: ['OWNER', 'TENANT'] } }, select: { userId: true } });
  const note = (userId: string, n: { kind: string; title: string; body?: string; link?: string; urgent?: boolean; refType?: string; refId?: string; minsAgo: number; read?: boolean }) =>
    ({ buildingId: building.id, userId, kind: n.kind, title: n.title, body: n.body ?? null, link: n.link ?? null, urgent: !!n.urgent, refType: n.refType ?? null, refId: n.refId ?? null, createdAt: new Date(now - n.minsAgo * 60_000), readAt: n.read ? new Date(now - n.minsAgo * 60_000 + 60_000) : null });
  await prisma.notification.createMany({ data: inA.map((m, i) => note(m.userId, { kind: 'notice', title: notice.title, body: notice.body!, link: '/inbox', refType: 'notice', refId: notice.id, minsAgo: 360, read: i % 3 !== 0 })) });
  await prisma.notice.update({ where: { id: notice.id }, data: { recipients: inA.length } });
  const asking = await prisma.visit.findFirstOrThrow({ where: { buildingId: building.id, status: 'ASKING' } });
  const p1 = await prisma.package.findFirstOrThrow({ where: { buildingId: building.id, number: 101 } });
  const p2 = await prisma.package.findFirstOrThrow({ where: { buildingId: building.id, number: 102 } });
  await prisma.notification.createMany({ data: [
    note(owner, { kind: 'package', title: 'مرسولهٔ شما در لابی است', body: `دیجی‌کالا · کارتن متوسط · کد تحویل: ${fa(p1.code)} · قفسهٔ A3`, link: '/concierge', refType: 'package', refId: p1.id, minsAgo: 90 }),
    note(owner, { kind: 'booking', title: 'رزرو سالن اجتماعات تأیید شد', link: '/booking', minsAgo: 60 * 30, read: true }),
    note(tenant, { kind: 'visit-ask', title: 'مهمان در لابی منتظر شماست', body: 'آقای کریمی', link: `/concierge#visit-${asking.id}`, urgent: true, refType: 'visit', refId: asking.id, minsAgo: 2 }),
    note(tenant, { kind: 'package', title: 'مرسولهٔ فاسدشدنی برایتان رسید', body: `پیک رستوران · غذا · کد تحویل: ${fa(p2.code)} · قفسهٔ یخچال`, link: '/concierge', urgent: true, refType: 'package', refId: p2.id, minsAgo: 30 }),
    note(users.MANAGER, { kind: 'incident', title: 'گزارش رویداد از لابی', body: 'آب از سقف پارکینگ کنار ستون ۸ چکه می‌کند؛ به مدیر خبر دادم.', link: '/lobby', urgent: true, refType: 'shift', minsAgo: 240 }),
    note(users.MANAGER, { kind: 'request', title: 'کار انجام شد: لکهٔ روغن کنار ستون ۸', body: '#1003 · با پودر جاذب تمیز شد', link: '/console/requests', minsAgo: 20 * 60, read: true }),
    note(users.TECHNICIAN, { kind: 'job', title: 'کار تازه برای شما: سه چراغ پارکینگ چشمک می‌زنند', body: '#1006 · پارکینگ طبقهٔ ۲- · امروز عصر', link: '/console/requests', minsAgo: 120 }),
    note(staff, { kind: 'job', title: 'کار تازه برای شما: چکهٔ شیر آب آشپزخانه', body: '#1001 · واحد 1204 · اجازهٔ ورود دارد · صبح‌ها تا ساعت ۱۲', link: '/console/requests', minsAgo: 27 * 60, read: true }),
  ] });

  // «رأی‌گیری»: one open question to the owners, one finished one for the residents of block الف
  const owners = await prisma.membership.findMany({ where: { buildingId: building.id, role: 'OWNER', unitId: { not: null } }, select: { userId: true, unitId: true } });
  const gate = await prisma.poll.create({ data: {
    buildingId: building.id, number: 1, title: 'تعویض درِ پارکینگ با درِ برقی ریموت‌دار', body: 'دو پیش‌فاکتور گرفته شده: ۴۲۰ و ۴۸۰ میلیون تومان. هزینه از صندوق ذخیره برداشته می‌شود و شارژ ماهانه تغییر نمی‌کند.',
    options: ['موافقم', 'مخالفم'], voters: 'OWNERS', weight: 'AREA', audience: { all: true }, quorumPct: 50, closesAt: new Date(now + 4 * day), createdById: users.MANAGER, createdAt: new Date(now - 2 * day),
  } });
  for (const [i, m] of owners.filter((m) => m.userId !== owner).slice(0, 5).entries()) await prisma.pollVote.create({ data: { pollId: gate.id, unitId: m.unitId!, voterId: m.userId, choice: i === 3 ? 1 : 0, createdAt: new Date(now - (40 - i * 5) * H) } });
  const quiet = await prisma.poll.create({ data: {
    buildingId: building.id, number: 2, title: 'ساعت آرامش بلوک الف از ۲۲ به ۲۳ برود؟', options: ['بله، ساعت ۲۳', 'نه، همان ۲۲', 'فرقی نمی‌کند'], voters: 'RESIDENTS', weight: 'UNIT', audience: { blocks: ['الف'] },
    closesAt: new Date(now - 3 * day), closedAt: new Date(now - 3 * day), liveResults: true, createdById: users.BOARD, createdAt: new Date(now - 10 * day),
  } });
  const blockAOcc = await prisma.membership.findMany({ where: { buildingId: building.id, unitId: { in: blockA }, role: { in: ['OWNER', 'TENANT'] } }, select: { userId: true, unitId: true, role: true } });
  const seen = new Set<string>();
  for (const [i, m] of blockAOcc.entries()) { if (seen.has(m.unitId!)) continue; seen.add(m.unitId!); await prisma.pollVote.create({ data: { pollId: quiet.id, unitId: m.unitId!, voterId: m.userId, choice: [0, 1, 0, 2][i % 4], createdAt: new Date(now - 5 * day) } }); }
  await prisma.notification.createMany({ data: [
    note(owner, { kind: 'poll', title: `رأی‌گیری: ${gate.title}`, body: 'تا چهار روز دیگر فرصت رأی دادن دارید.', link: `/polls/${gate.id}`, refType: 'poll', refId: gate.id, minsAgo: 48 * 60 }),
  ] });

  // dues: a resident's own transfer report waiting for the accountant, and a no-debt certificate for 1204
  const late = byNumber('1601');
  const lateOwner = await prisma.user.create({ data: { phone: '+989121000009', displayName: 'ساکن 1601' } });
  await prisma.membership.create({ data: { userId: lateOwner.id, buildingId: building.id, role: 'OWNER', unitId: late.id } });
  const lateSt = await prisma.statement.findFirstOrThrow({ where: { unitId: late.id, periodId: aban.id } });
  const rep = await prisma.payment.create({ data: {
    buildingId: building.id, unitId: late.id, amountRial: lateSt.amountRial, bankReference: '6037-998812', memo: 'کارت‌به‌کارت از بانک ملی', status: 'PENDING', makerId: lateOwner.id,
    source: 'RESIDENT', paidOn: new Date(now - day), createdAt: new Date(now - 20 * H),
    ...(() => { const r = seedFile('receipt-1601.jpg'); return { receiptMime: r.mime, receipt: new Uint8Array(r.bytes), receiptSha256: r.sha256 }; })(),
  } });
  const lastEntry = await prisma.journalEntry.findFirst({ where: { buildingId: building.id }, orderBy: { seq: 'desc' }, select: { hash: true } });
  const cl = await prisma.clearance.create({ data: {
    buildingId: building.id, unitId: byNumber('1204').id, number: 1, code: 'K7M2Q9XA', balanceRial: '0', ledgerHash: lastEntry?.hash ?? null, purpose: 'برای دفترخانه، فروش واحد',
    issuedToId: owner, issuedAt: new Date(now - 3 * day), validUntil: new Date(now + 27 * day),
  } });
  await prisma.notification.createMany({ data: [
    note(acc, { kind: 'payment', title: 'گزارش واریز واحد ۱۶۰۱', body: `${(BigInt(lateSt.amountRial.toString()) / 10n).toLocaleString('fa-IR')} تومان · پیگیری \u20666037-998812\u2069`, link: '/console/payments', refType: 'payment', refId: rep.id, minsAgo: 20 * 60 }),
    note(users.MANAGER, { kind: 'clearance', title: 'گواهی عدم بدهی واحد ۱۲۰۴ صادر شد', body: cl.purpose!, link: `/c/${cl.code}`, refType: 'clearance', refId: cl.id, minsAgo: 3 * 24 * 60, read: true }),
  ] });

  // contracts: one ending soon, a lapsed permit, a policy in force, a renewed pump contract, an ended one
  const ct = async (number: number, d: Record<string, unknown>) => prisma.contract.create({ data: { buildingId: building.id, number, createdById: users.MANAGER, ...d } as never });
  const pdf = seedFile('contract-lift.pdf').bytes;
  const lift = await ct(1, { kind: 'SERVICE', category: 'elevator', title: 'سرویس ماهانهٔ آسانسورها', vendor: 'آسانسور نمونه', vendorPhone: '02188001122', startsOn: new Date(now - 353 * day), endsOn: new Date(now + 12 * day), amountRial: '180000000', cycle: 'MONTH', noticeDays: 30, note: 'دو بازدید در ماه، تعویض قطعه با پیش‌فاکتور جدا، پاسخ اضطراری زیر ۲ ساعت.', docMime: 'application/pdf', doc: new Uint8Array(pdf), docSha256: createHash('sha256').update(pdf).digest('hex'), warnedAt: new Date(now - 18 * day) });
  const permit = await ct(2, { kind: 'LICENSE', category: 'elevator', title: 'گواهی استاندارد آسانسور شمالی', vendor: 'شرکت بازرسی نمونه', endsOn: new Date(now - 3 * day), noticeDays: 60, warnedAt: new Date(now - 63 * day), lapsedAt: new Date(now - 2 * day) });
  await ct(3, { kind: 'INSURANCE', category: 'building', title: 'بیمهٔ آتش‌سوزی و مسئولیت مشاعات', vendor: 'بیمهٔ نمونه', vendorPhone: '02161000000', startsOn: new Date(now - 120 * day), endsOn: new Date(now + 245 * day), amountRial: '420000000', cycle: 'YEAR', noticeDays: 45 });
  const pumpOld = await ct(4, { kind: 'SERVICE', category: 'pump', title: 'نگهداری موتورخانه و پمپ‌ها', vendor: 'تأسیسات نمونه', vendorPhone: '09125550000', startsOn: new Date(now - 400 * day), endsOn: new Date(now - 35 * day), amountRial: '90000000', cycle: 'MONTH', noticeDays: 30, warnedAt: new Date(now - 65 * day) });
  await ct(5, { kind: 'SERVICE', category: 'pump', title: 'نگهداری موتورخانه و پمپ‌ها', vendor: 'تأسیسات نمونه', vendorPhone: '09125550000', startsOn: new Date(now - 34 * day), endsOn: new Date(now + 331 * day), amountRial: '110000000', cycle: 'MONTH', noticeDays: 30, renewsId: pumpOld.id });
  await ct(6, { kind: 'SERVICE', category: 'cleaning', title: 'نظافت مشاعات', vendor: 'خدمات نظافتی پاکان', startsOn: new Date(now - 200 * day), endsOn: new Date(now + 165 * day), amountRial: '60000000', cycle: 'MONTH', endedAt: new Date(now - 20 * day), endedReason: 'کیفیت پایین؛ نظافت به سرایدار سپرده شد' });
  await ct(7, { kind: 'SERVICE', category: 'fire', title: 'شارژ کپسول‌ها و بازدید سامانهٔ اطفا', vendor: 'ایمن‌سازان', endsOn: new Date(now + 70 * day), amountRial: '35000000', cycle: 'YEAR', noticeDays: 30 });
  const mgrBoard = (await prisma.membership.findMany({ where: { buildingId: building.id, role: { in: ['MANAGER', 'BOARD'] } }, select: { userId: true } })).map((m) => m.userId);
  await prisma.notification.createMany({ data: mgrBoard.flatMap((u) => [
    note(u, { kind: 'contract', title: 'قرارداد «سرویس ماهانهٔ آسانسورها» ۳۰ روز دیگر تمام می‌شود', body: 'برای تمدید یا عوض کردن پیمانکار وقت هست · آسانسور نمونه', link: `/console/contracts/${lift.id}`, refType: 'contract', refId: lift.id, minsAgo: 18 * 24 * 60, read: true }),
    note(u, { kind: 'contract', title: 'پروانه «گواهی استاندارد آسانسور شمالی» تمام شده و تمدید نشده است', body: '۲ روز از پایانش گذشته · شرکت بازرسی نمونه', link: `/console/contracts/${permit.id}`, refType: 'contract', refId: permit.id, urgent: true, minsAgo: 2 * 24 * 60 }),
  ]) });

  // parking: a space per unit on two levels, four guest spaces, a few cars, guest holds and one «blocking» alert
  await prisma.parkingSpot.createMany({ data: unitRows.map((u, i) => ({ buildingId: building.id, code: `P-${i + 1}`, level: i < 32 ? '-1' : '-2', kind: 'UNIT' as const, unitId: u.id })) });
  await prisma.parkingSpot.createMany({ data: [1, 2, 3, 4].map((i) => ({ buildingId: building.id, code: `G-${i}`, level: '-1', kind: 'GUEST' as const })) });
  const g = await prisma.parkingSpot.findMany({ where: { buildingId: building.id, kind: 'GUEST' }, orderBy: { code: 'asc' } });
  await prisma.vehicle.createMany({ data: [
    { buildingId: building.id, unitId: byNumber('1204').id, plate: '12ب345-67', label: 'تویوتا کمری مشکی', createdById: owner },
    { buildingId: building.id, unitId: byNumber('1204').id, plate: '55ص781-11', label: 'رنو تلیسمان سفید', createdById: owner },
    { buildingId: building.id, unitId: byNumber('0802').id, plate: '22ی456-78', label: 'پژو ۲۰۶ نقره‌ای', createdById: tenant },
  ] });
  const hourT = (plusDays: number, h: number) => new Date(`${tDate(now + plusDays * day)}T${String(h).padStart(2, '0')}:00:00+03:30`);
  await prisma.parkingHold.createMany({ data: [
    { buildingId: building.id, spotId: g[0].id, unitId: byNumber('0802').id, guestName: 'خانم رضایی', plate: '33الف111-44', startsAt: hourT(0, 17), endsAt: hourT(0, 21), createdById: tenant },
    { buildingId: building.id, spotId: g[1].id, unitId: byNumber('0301').id, guestName: 'تعمیرکار کولر', startsAt: hourT(0, 10), endsAt: hourT(0, 13), createdById: users.MANAGER },
    { buildingId: building.id, spotId: g[0].id, unitId: byNumber('1204').id, guestName: 'پدر و مادر', plate: '44د222-10', startsAt: hourT(1, 19), endsAt: hourT(1, 23), createdById: owner },
  ] });
  const blockerBy = (await prisma.membership.findFirstOrThrow({ where: { buildingId: building.id, unit: { number: '0301' } } })).userId;
  const al = await prisma.parkingAlert.create({ data: { buildingId: building.id, plate: '22ی456-78', note: 'جلوی جای P-31 پارک شده', reporterId: blockerBy, unitId: byNumber('0802').id, createdAt: new Date(now - 6 * 60_000) } });
  await prisma.notification.createMany({ data: [
    note(tenant, { kind: 'parking', title: 'خودروی شما (۲۲ ی ۴۵۶ ـ ۷۸) راه یک خودرو را بسته است', body: al.note!, link: `/parking#alert-${al.id}`, refType: 'alert', refId: al.id, urgent: true, minsAgo: 6 }),
  ] });

  // renovation permits: unit 1601 is mid-way through new floors; 1204 waits for a painting permit
  const dayT = (plusDays: number) => new Date(`${tDate(now + plusDays * day)}T00:00:00+03:30`);
  await prisma.renovationPermit.create({ data: {
    buildingId: building.id, unitId: late.id, number: 1, scope: ['FLOORING', 'PAINT'], description: 'برداشتن سرامیک کف پذیرایی و اجرای پارکت؛ نقاشی دیوارها', contractor: 'کارگاه پارکت نمونه', contractorPhone: '02100000000', crew: 3,
    startsOn: dayT(-3), endsOn: dayT(9), hoursFrom: '08:00', hoursTo: '17:00', status: 'APPROVED', conditions: 'نخاله تا ساعت ۱۷ با کیسه بیرون برود؛ کف و دیوارهٔ آسانسور پوشانده شود', requestedById: lateOwner.id, decidedById: users.MANAGER, decidedAt: new Date(now - 5 * day),
  } });
  await prisma.renovationPermit.create({ data: {
    buildingId: building.id, unitId: byNumber('1204').id, number: 2, scope: ['PAINT'], description: 'نقاشی اتاق‌خواب‌ها و راهرو؛ بدون تخریب', contractor: 'آقای نقاش نمونه', crew: 2,
    startsOn: dayT(5), endsOn: dayT(8), hoursFrom: '09:00', hoursTo: '16:00', requestedById: owner,
  } });

  // keys at the desk: 1204 left one for the cleaner; 0802 is bringing a spare
  await prisma.keyDeposit.create({ data: { buildingId: building.id, unitId: byNumber('1204').id, number: 1, kind: 'HANDOFF', label: 'در اصلی واحد', forName: 'خانم احمدی (نظافت)', validUntil: new Date(now + 3 * day), code: '482915', slot: 'A-3', status: 'HELD', createdById: owner, receivedAt: new Date(now - 2 * H), handledById: users.LOBBY } });
  await prisma.keyDeposit.create({ data: { buildingId: building.id, unitId: byNumber('0802').id, number: 2, kind: 'SPARE', label: 'یدک در اصلی', code: '730264', status: 'EXPECTED', createdById: tenant, createdAt: new Date(now - 20 * 60_000) } });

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
