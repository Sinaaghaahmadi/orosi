import { describe, expect, it } from 'vitest';
import { statementDueDate, toJalali } from '../common/jalali.js';
import { allocateBalances, allocateStatuses, statementAllocation, isPastDue, unitsOf } from './statement-status.js';

const day = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-13T08:00:00Z');
const past = new Date(now.getTime() - 10 * day);
const future = new Date(now.getTime() + 10 * day);

describe('allocateStatuses (oldest first, D-60)', () => {
  it('marks a statement PAID when the unit paid it before it was issued', () => {
    expect(allocateStatuses([{ id: 'azar', amountRial: 100n, dueDate: future }], 100n, now)).toEqual([{ id: 'azar', status: 'PAID' }]);
  });

  it('pays the oldest statement first and leaves the newest owing', () => {
    const r = allocateStatuses(
      [
        { id: 'aban', amountRial: 100n, dueDate: past },
        { id: 'azar', amountRial: 100n, dueDate: future },
      ],
      150n,
      now,
    );
    expect(r).toEqual([
      { id: 'aban', status: 'PAID' },
      { id: 'azar', status: 'PARTIAL' },
    ]);
  });

  it('updates an older statement too, not only the latest one', () => {
    const r = allocateStatuses(
      [
        { id: 'aban', amountRial: 100n, dueDate: past },
        { id: 'azar', amountRial: 100n, dueDate: future },
      ],
      100n,
      now,
    );
    expect(r[0]).toEqual({ id: 'aban', status: 'PAID' });
    expect(r[1]).toEqual({ id: 'azar', status: 'DUE' });
  });

  it('marks an unpaid or partly paid statement OVERDUE once its due day has passed', () => {
    expect(allocateStatuses([{ id: 'a', amountRial: 100n, dueDate: past }], 0n, now)[0].status).toBe('OVERDUE');
    expect(allocateStatuses([{ id: 'a', amountRial: 100n, dueDate: past }], 40n, now)[0].status).toBe('OVERDUE');
  });

  it('keeps DUE through the whole due day', () => {
    const dueToday = new Date(Date.UTC(2026, 11, 13));
    expect(isPastDue(dueToday, new Date('2026-12-13T20:00:00Z'))).toBe(false);
    expect(isPastDue(dueToday, new Date('2026-12-14T00:00:00Z'))).toBe(true);
    expect(allocateStatuses([{ id: 'a', amountRial: 100n, dueDate: dueToday }], 0n, new Date('2026-12-13T20:00:00Z'))[0].status).toBe('DUE');
  });

  it('treats a negative balance (more owed than billed) as nothing paid, and credit as covering later statements', () => {
    expect(allocateStatuses([{ id: 'a', amountRial: 100n, dueDate: future }], -50n, now)[0].status).toBe('DUE');
    expect(allocateStatuses([{ id: 'a', amountRial: 100n, dueDate: future }], 250n, now)[0].status).toBe('PAID');
  });
});

describe('statementDueDate', () => {
  it('falls on the due day of the month after the period', () => {
    const d = toJalali(statementDueDate(1405, 9, 15));
    expect([d.jy, d.jm, d.jd]).toEqual([1405, 10, 15]);
  });
  it('rolls Esfand into Farvardin of the next year', () => {
    const d = toJalali(statementDueDate(1405, 12, 10));
    expect([d.jy, d.jm, d.jd]).toEqual([1406, 1, 10]);
  });
  it('clamps a day past the end of a 30-day month', () => {
    const d = toJalali(statementDueDate(1405, 6, 31)); // due in Mehr, which has 30 days
    expect([d.jy, d.jm, d.jd]).toEqual([1405, 7, 30]);
  });
});

describe('unitsOf', () => {
  it('lists each unit a set of lines touches once', () => {
    expect(unitsOf([{ unitId: 'u1' }, { unitId: null }, { unitId: 'u1' }, { unitId: 'u2' }])).toEqual(['u1', 'u2']);
  });
});

it('changes status at midnight in Tehran', () => {
  const due = new Date('2026-12-13T00:00:00Z');
  expect(isPastDue(due, new Date('2026-12-13T20:29:59.999Z'))).toBe(false);
  expect(isPastDue(due, new Date('2026-12-13T20:30:00Z'))).toBe(true);
});

describe('statement balances in rial', () => {
  it.each([[past, 'OVERDUE'], [future, 'PARTIAL']] as const)('retains the exact unpaid portion for %s', (dueDate, status) => {
    const slots = [
      { id: 'old', amountRial: 100n, dueDate: past },
      { id: 'current', amountRial: 10000001n, dueDate },
      { id: 'next', amountRial: 17n, dueDate: future },
    ];
    expect(allocateBalances(slots, 4000100n, now)).toEqual([
      { id: 'old', status: 'PAID', outstandingRial: 0n },
      { id: 'current', status, outstandingRial: 6000001n },
      { id: 'next', status: 'DUE', outstandingRial: 17n },
    ]);
  });

  it('never turns excess credit into a negative statement balance', () => {
    const amountRial = 9007199254740993n;
    const slots = [{ id: 'one', amountRial, dueDate: past }];
    expect(allocateBalances(slots, amountRial + 1n, now)[0].outstandingRial).toBe(0n);
    expect(allocateBalances(slots, -1n, now)[0].outstandingRial).toBe(amountRial);
  });
});

it('reads FIFO in period order, including unbilled debits, and rejects unrelated statement IDs', async () => {
  const slot = { unitId: 'u', amountRial: 100n, dueDate: past, status: 'DUE' };
  const db = {
    statement: { findMany: async () => [
      { ...slot, id: 'newer', period: { year: 1405, month: 1 } },
      { ...slot, id: 'older', period: { year: 1404, month: 12 } },
    ] },
    journalLine: { groupBy: async ({ _sum }: { _sum: { creditRial?: boolean } }) => [
      { unitId: 'u', _sum: _sum.creditRial ? { debitRial: 230n, creditRial: 140n } : { debitRial: 30n } },
    ] },
  } as unknown as Parameters<typeof statementAllocation>[0];
  expect(await statementAllocation(db, 'u', 'newer', now)).toEqual({ id: 'newer', status: 'OVERDUE', outstandingRial: 60n });
  expect(await statementAllocation(db, 'u', 'other', now)).toBeUndefined();
});
