import { describe, expect, it } from 'vitest';
import { canMove, dueAt, isOverdue, SLA_HOURS } from './policy.js';
import { looksLike } from './requests.service.js';

describe('request policy', () => {
  it('due time follows the priority', () => {
    const t = new Date('2026-12-13T08:00:00Z');
    expect(dueAt(t, 'URGENT').toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(dueAt(t, 'NORMAL').getTime() - t.getTime()).toBe(SLA_HOURS.NORMAL * 3600_000);
  });

  it('only open requests can be overdue', () => {
    const past = new Date(Date.now() - 1000);
    expect(isOverdue({ status: 'ASSIGNED', dueAt: past })).toBe(true);
    expect(isOverdue({ status: 'DONE', dueAt: past })).toBe(false);
    expect(isOverdue({ status: 'RECEIVED', dueAt: new Date(Date.now() + 60_000) })).toBe(false);
  });

  it('a manager moves any open request; staff only marks their own assigned work done', () => {
    expect(canMove('RECEIVED', 'REVIEWING', ['MANAGER'], false)).toBe(true);
    expect(canMove('ASSIGNED', 'DONE', ['STAFF'], true)).toBe(true);
    expect(canMove('ASSIGNED', 'DONE', ['STAFF'], false)).toBe(false);
    expect(canMove('ASSIGNED', 'CANCELED', ['STAFF'], true)).toBe(false);
    expect(canMove('RECEIVED', 'DONE', ['OWNER'], false)).toBe(false);
  });

  it('nobody but the requester leaves DONE, and CANCELED is final', () => {
    expect(canMove('DONE', 'CLOSED', ['MANAGER'], false)).toBe(false);
    expect(canMove('DONE', 'REVIEWING', ['ADMIN'], false)).toBe(false);
    expect(canMove('CANCELED', 'REVIEWING', ['MANAGER'], false)).toBe(false);
  });

  it('a photo must start with its image signature', () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    expect(looksLike('image/jpeg', jpg)).toBe(true);
    expect(looksLike('image/png', jpg)).toBe(false);
    expect(looksLike('image/jpeg', Buffer.from('<html><script>'))).toBe(false);
  });
});
