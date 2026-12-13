import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ChargesService } from './charges.service.js';
import { groupOtherUnits, JournalService, ownerMemo } from './journal.service.js';

describe('ownerMemo', () => {
  const mine = 'u-1204';
  it('hides the unit number and bank reference of another unit', () => {
    const e = { kind: 'PAYMENT' as const, memo: 'پرداخت · واحد 803 · REF-77 · ثبت توسط ACCOUNTANT', lines: [{ unitId: 'u-803' }, { unitId: null }] };
    expect(ownerMemo(e, mine)).toBe('پرداخت شارژ یک واحد');
  });
  it('keeps the memo of the owner’s own unit and of building-wide entries', () => {
    expect(ownerMemo({ kind: 'CHARGE', memo: 'شارژ واحد 1204', lines: [{ unitId: mine }, { unitId: null }] }, mine)).toBe('شارژ واحد 1204');
    expect(ownerMemo({ kind: 'EXPENSE', memo: 'تعمیر آسانسور', lines: [{ unitId: null }, { unitId: null }] }, mine)).toBe('تعمیر آسانسور');
  });
});

describe('groupOtherUnits (owner ledger privacy)', () => {
  const mine = 'u-1204';
  let seq = 0;
  const entry = (kind: 'CHARGE' | 'PAYMENT' | 'EXPENSE', unitId: string | null, rial: string, periodId = 'p9') => ({
    id: `e${++seq}`, seq, kind, memo: `memo ${seq}`, periodId, createdAt: new Date(), hash: `h${seq}`, reversesId: null, expense: null,
    lines: [
      { fund: 'OPERATING' as const, account: kind === 'EXPENSE' ? 'expense:x' : kind === 'CHARGE' ? 'receivable' : 'bank', unitId: kind === 'PAYMENT' ? null : unitId, debitRial: rial, creditRial: '0' },
      { fund: 'OPERATING' as const, account: kind === 'EXPENSE' ? 'bank' : kind === 'CHARGE' ? 'charges' : 'receivable', unitId: kind === 'PAYMENT' ? unitId : null, debitRial: '0', creditRial: rial },
    ],
  });

  it('merges other units’ charges and payments into one row per period and kind', () => {
    const rows = groupOtherUnits(
      [entry('PAYMENT', 'u-803', '300'), entry('PAYMENT', 'u-901', '450'), entry('CHARGE', 'u-803', '300'), entry('CHARGE', 'u-901', '450')].reverse(),
      [mine],
    );
    expect(rows).toHaveLength(2);
    const pay = rows.find((r) => r.kind === 'PAYMENT')!;
    expect(pay.memo).toBe('پرداخت شارژ واحدها (۲ پرداخت)');
    expect(pay.lines).toEqual([
      { fund: 'OPERATING', account: 'bank', unitId: null, debitRial: '750', creditRial: '0' },
      { fund: 'OPERATING', account: 'receivable', unitId: null, debitRial: '0', creditRial: '750' },
    ]);
    expect(JSON.stringify(rows)).not.toContain('u-803');
  });

  it('keeps the owner’s own entries and building-wide expenses one by one', () => {
    const rows = groupOtherUnits([entry('EXPENSE', null, '900'), entry('PAYMENT', mine, '300'), entry('PAYMENT', 'u-803', '300')], [mine]);
    expect(rows.map((r) => r.kind)).toEqual(['EXPENSE', 'PAYMENT', 'PAYMENT']);
    expect(rows[1].lines.some((l) => l.unitId === mine)).toBe(true);
    expect(rows[2].lines.every((l) => l.unitId === null)).toBe(true);
  });

  it('marks lines of every unit an owner holds, not only the first one', () => {
    const rows = groupOtherUnits([entry('CHARGE', 'u-1204', '300'), entry('CHARGE', 'u-1205', '300')], ['u-1204', 'u-1205']);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.lines.some((l) => l.unitId !== null))).toBe(true);
  });
});

type P = { id: string; buildingId: string; year: number; month: number; status: 'OPEN' | 'CLOSING' | 'CLOSED' };
function fakeTx(periods: P[]) {
  const byOrder = (dir: 1 | -1) => [...periods].sort((a, b) => dir * (a.year - b.year || a.month - b.month));
  return {
    fiscalPeriod: {
      findUnique: async ({ where }: { where: { buildingId_year_month: { year: number; month: number } } }) =>
        periods.find((p) => p.year === where.buildingId_year_month.year && p.month === where.buildingId_year_month.month) ?? null,
      findFirst: async ({ where, orderBy }: { where: { status?: { not: string } }; orderBy: { year: 'asc' | 'desc' }[] }) =>
        byOrder(orderBy[0].year === 'asc' ? 1 : -1).find((p) => !where.status || p.status !== where.status.not) ?? null,
      create: async ({ data }: { data: Omit<P, 'id' | 'status'> }) => ({ id: 'new', status: 'OPEN', ...data }),
    },
  };
}

describe('getOrCreateOpenPeriod', () => {
  const svc = new ChargesService({} as PrismaService, {} as JournalService);
  const run = (periods: P[], y: number, m: number) => svc.getOrCreateOpenPeriod('b', y, m, fakeTx(periods) as never);

  it('returns the open period', async () => {
    await expect(run([{ id: 'p9', buildingId: 'b', year: 1405, month: 9, status: 'OPEN' }], 1405, 9)).resolves.toMatchObject({ id: 'p9' });
  });
  it('refuses a second open month while one is open', async () => {
    await expect(run([{ id: 'p9', buildingId: 'b', year: 1405, month: 9, status: 'OPEN' }], 1405, 10)).rejects.toBeInstanceOf(ConflictException);
  });
  it('refuses a month before or far after the latest closed one', async () => {
    const closed: P[] = [{ id: 'p9', buildingId: 'b', year: 1405, month: 9, status: 'CLOSED' }];
    await expect(run(closed, 1404, 1)).rejects.toBeInstanceOf(ConflictException);
    await expect(run(closed, 1405, 12)).rejects.toBeInstanceOf(ConflictException);
    await expect(run(closed, 1405, 10)).resolves.toMatchObject({ year: 1405, month: 10 });
  });
  it('rolls Esfand over to Farvardin of the next year', async () => {
    await expect(run([{ id: 'p12', buildingId: 'b', year: 1405, month: 12, status: 'CLOSED' }], 1406, 1)).resolves.toMatchObject({ year: 1406, month: 1 });
  });
  it('lets a new building open its first period', async () => {
    await expect(run([], 1405, 9)).resolves.toMatchObject({ year: 1405, month: 9 });
  });
});
