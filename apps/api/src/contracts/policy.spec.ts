import { describe, expect, it } from 'vitest';
import { contractStatus, daysLeft } from './policy.js';

// 2026-12-13 09:00 Tehran
const now = new Date('2026-12-13T05:30:00Z');
const day = (iso: string) => new Date(`${iso}T00:00:00+03:30`);

describe('contract status', () => {
  it('counts Tehran days to the end day', () => {
    expect(daysLeft(day('2026-12-13'), now)).toBe(0);
    expect(daysLeft(day('2026-12-14'), now)).toBe(1);
    expect(daysLeft(day('2026-12-12'), now)).toBe(-1);
    // just before Tehran midnight is still the same day
    expect(daysLeft(new Date('2026-12-13T20:29:00Z'), now)).toBe(0);
  });
  it('is active, then ending inside the notice window, then lapsed after the end day', () => {
    const c = (endsOn: Date, extra = {}) => contractStatus({ endsOn, noticeDays: 30, endedAt: null, renewed: false, ...extra }, now);
    expect(c(day('2027-02-01'))).toBe('ACTIVE');
    expect(c(day('2027-01-12'))).toBe('ENDING');
    expect(c(day('2026-12-13'))).toBe('ENDING');
    expect(c(day('2026-12-12'))).toBe('LAPSED');
  });
  it('a renewed or stopped contract is settled, whatever its dates', () => {
    expect(contractStatus({ endsOn: day('2026-12-01'), noticeDays: 30, endedAt: null, renewed: true }, now)).toBe('RENEWED');
    expect(contractStatus({ endsOn: day('2027-12-01'), noticeDays: 30, endedAt: now, renewed: false }, now)).toBe('ENDED');
  });
});
