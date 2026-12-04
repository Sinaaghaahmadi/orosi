import { describe, expect, it } from 'vitest';
import { normalizePhone } from './phone.js';

describe('normalizePhone', () => {
  it('maps every common spelling to E.164', () => {
    for (const raw of ['09120000001', '۰۹۱۲۰۰۰۰۰۰۱', '0912 000 0001', '9120000001', '+989120000001', '00989120000001']) {
      expect(normalizePhone(raw)).toBe('+989120000001');
    }
  });
  it('rejects non-mobile numbers', () => {
    expect(() => normalizePhone('02112345678')).toThrow();
  });
});
