import { describe, expect, it } from 'vitest';
import { statementDueDate, toJalali } from '../common/jalali.js';
import { allocateStatuses, isPastDue, unitsOf } from './statement-status.js';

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
