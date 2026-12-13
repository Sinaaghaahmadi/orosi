import { describe, expect, it } from 'vitest';
import { payLightOf, presenceOf } from './lights.js';

describe('manager lights', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  it('lights presence by recent use, membership, invites', () => {
    expect(presenceOf([{ lastSeenAt: new Date(now - 2 * 86_400_000) }], 0, now)).toBe('active');
    expect(presenceOf([{ lastSeenAt: new Date(now - 9 * 86_400_000) }, { lastSeenAt: null }], 1, now)).toBe('joined');
    expect(presenceOf([], 2, now)).toBe('invited');
    expect(presenceOf([], 0, now)).toBe('none');
  });
  it('lets overdue win, then a waiting transfer report, then the statement', () => {
    expect(payLightOf('PAID', 1, 0)).toBe('overdue');
    expect(payLightOf('DUE', 0, 1)).toBe('pending');
    expect(payLightOf('PAID', 0, 1)).toBe('paid');
    expect(payLightOf('PARTIAL', 0, 0)).toBe('due');
    expect(payLightOf(null, 0, 0)).toBe('none');
  });
});
