import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ChargesService } from './charges.service.js';
import { JournalService, ownerMemo } from './journal.service.js';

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
