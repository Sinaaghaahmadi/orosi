import { describe, expect, it } from 'vitest';
import { inQuiet, tehranMinutes } from './inbox.service.js';

describe('quiet hours', () => {
  const at = (h: number, m = 0) => h * 60 + m;
  it('a same-day window', () => {
    expect(inQuiet('13:00', '16:00', at(14))).toBe(true);
    expect(inQuiet('13:00', '16:00', at(16))).toBe(false);
    expect(inQuiet('13:00', '16:00', at(12, 59))).toBe(false);
  });
  it('a window that runs past midnight', () => {
    expect(inQuiet('22:00', '07:00', at(23, 30))).toBe(true);
    expect(inQuiet('22:00', '07:00', at(3))).toBe(true);
    expect(inQuiet('22:00', '07:00', at(7))).toBe(false);
    expect(inQuiet('22:00', '07:00', at(12))).toBe(false);
  });
  it('no window, never quiet', () => {
    expect(inQuiet(null, null, at(3))).toBe(false);
    expect(inQuiet('22:00', null, at(23))).toBe(false);
  });
  it('Tehran clock is UTC+03:30', () => {
    expect(tehranMinutes(new Date('2026-12-13T20:30:00Z'))).toBe(0);
    expect(tehranMinutes(new Date('2026-12-13T05:00:00Z'))).toBe(8 * 60 + 30);
  });
});
