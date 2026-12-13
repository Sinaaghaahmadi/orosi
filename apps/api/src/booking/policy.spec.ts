import { describe, expect, it } from 'vitest';
import { checkHours, fits, slotsOn, tehranDate, tehranInstant, weekday, weekStart } from './policy.js';

describe('booking policy', () => {
  it('maps Tehran wall clock to instants with the fixed +03:30 offset', () => {
    expect(tehranInstant('2026-12-13', 8 * 60).toISOString()).toBe('2026-12-13T04:30:00.000Z');
    expect(tehranDate(new Date('2026-12-13T20:29:00Z'))).toBe('2026-12-13');
    expect(tehranDate(new Date('2026-12-13T20:30:00Z'))).toBe('2026-12-14');
  });

  it('numbers the week from Saturday', () => {
    expect(weekday('2026-12-12')).toBe(0); // Saturday
    expect(weekday('2026-12-18')).toBe(6); // Friday
    expect(weekStart(new Date('2026-12-16T10:00:00Z')).toISOString()).toBe(tehranInstant('2026-12-12', 0).toISOString());
  });

  it('cuts a window into whole sessions and keeps each window’s audience', () => {
    const hours = [
      { day: 0, from: '08:00', to: '11:30', audience: 'WOMEN' as const },
      { day: 0, from: '18:00', to: '20:00', audience: 'MEN' as const },
    ];
    const s = slotsOn('2026-12-12', hours, 90);
    expect(s.map((x) => [tehranDate(x.startAt), x.audience])).toHaveLength(3);
    expect(s[1].startAt.toISOString()).toBe(tehranInstant('2026-12-12', 9 * 60 + 30).toISOString());
    expect(s[2].audience).toBe('MEN');
    expect(slotsOn('2026-12-13', hours, 90)).toEqual([]);
  });

  it('rejects broken or overlapping schedules', () => {
    expect(checkHours([])).toBeTypeOf('string');
    expect(checkHours([{ day: 7, from: '08:00', to: '09:00' }])).toBeTypeOf('string');
    expect(checkHours([{ day: 1, from: '10:00', to: '09:00' }])).toBeTypeOf('string');
    expect(checkHours([{ day: 1, from: '08:00', to: '12:00' }, { day: 1, from: '11:00', to: '13:00' }])).toBeTypeOf('string');
    expect(checkHours([{ day: 1, from: '08:00', to: '12:00' }, { day: 1, from: '12:00', to: '13:00', audience: 'FAMILY' }])).toHaveLength(2);
  });

  it('counts people for shared spaces and bookings for exclusive ones', () => {
    expect(fits('SHARED', 10, { people: 8, bookings: 3 }, 2)).toBe(true);
    expect(fits('SHARED', 10, { people: 9, bookings: 3 }, 2)).toBe(false);
    expect(fits('EXCLUSIVE', 40, { people: 0, bookings: 0 }, 30)).toBe(true);
    expect(fits('EXCLUSIVE', 40, { people: 1, bookings: 1 }, 1)).toBe(false);
  });
});

describe('who runs the booking desk', () => {
  it('lets the lobby run the day, as the panel\'s تالار tab promises', async () => {
    const { atDesk, canManage } = await import('./policy.js');
    expect(atDesk(['LOBBY'])).toBe(true);
    expect(atDesk(['STAFF'])).toBe(true);
    expect(atDesk(['OWNER'])).toBe(false);
    expect(canManage(['LOBBY'])).toBe(false);
  });
});
