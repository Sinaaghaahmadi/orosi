import { describe, expect, it } from 'vitest';
import { dayStart, neighbours, phase, spanDays, workingNow } from './policy.js';

// 2026-12-16 is a Wednesday; 2026-12-18 a Friday
const at = (iso: string) => new Date(iso);
const permit = { status: 'APPROVED', startsOn: dayStart('2026-12-15'), endsOn: dayStart('2026-12-20'), hoursFrom: '08:00', hoursTo: '17:00' };

describe('renovation policy', () => {
  it('phase follows Tehran days, end day included', () => {
    expect(phase(permit, at('2026-12-14T20:29:00Z'))).toBe('UPCOMING'); // 23:59 Tehran on the 14th
    expect(phase(permit, at('2026-12-14T20:31:00Z'))).toBe('ACTIVE'); // 00:01 on the 15th
    expect(phase(permit, at('2026-12-20T20:00:00Z'))).toBe('ACTIVE'); // 23:30 on the 20th
    expect(phase(permit, at('2026-12-20T21:00:00Z'))).toBe('OVERDUE');
    expect(phase({ ...permit, status: 'REQUESTED' }, at('2026-12-16T08:00:00Z'))).toBe('REQUESTED');
    expect(spanDays(permit.startsOn, permit.endsOn)).toBe(6);
  });

  it('crews work inside the daily hours, never on Friday', () => {
    expect(workingNow(permit, at('2026-12-16T05:00:00Z'))).toBe(true); // 08:30 Wednesday
    expect(workingNow(permit, at('2026-12-16T04:00:00Z'))).toBe(false); // 07:30
    expect(workingNow(permit, at('2026-12-16T13:30:00Z'))).toBe(false); // 17:00 sharp
    expect(workingNow(permit, at('2026-12-18T07:00:00Z'))).toBe(false); // Friday 10:30
    expect(workingNow({ ...permit, status: 'REQUESTED' }, at('2026-12-16T05:00:00Z'))).toBe(false);
  });

  it('neighbours are the same block, one floor either way', () => {
    const u = (id: string, floor: number, block: string | null) => ({ id, floor, block });
    const all = [u('a', 5, 'A'), u('b', 4, 'A'), u('c', 6, 'A'), u('d', 7, 'A'), u('e', 5, 'B'), u('f', 5, 'A')];
    expect(neighbours(all, all[0]).map((x) => x.id)).toEqual(['b', 'c', 'f']);
    expect(neighbours([u('x', 1, null), u('y', 2, null)], u('x', 1, null)).map((x) => x.id)).toEqual(['y']);
  });
});
