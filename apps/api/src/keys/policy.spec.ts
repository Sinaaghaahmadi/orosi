import { describe, expect, it } from 'vitest';
import { checkCode, cleanCode, MAX_TRIES } from './policy.js';

describe('key policy', () => {
  it('reads codes however they are typed', () => {
    expect(cleanCode('۱۲۳ ۴۵۶')).toBe('123456');
    expect(cleanCode('12-34-56')).toBe('123456');
    expect(cleanCode('١٢٣٤٥٦')).toBe('123456');
    expect(cleanCode(undefined)).toBe('');
  });
  it('gives with the right code, locks after too many wrong ones, and stops an expired handoff', () => {
    const k = { code: '123456', tries: 0, kind: 'HANDOFF' as const, validUntil: new Date('2026-12-20T00:00:00Z') };
    const now = new Date('2026-12-15T10:00:00Z');
    expect(checkCode(k, '۱۲۳۴۵۶', now)).toBe('GIVE');
    expect(checkCode(k, '111111', now)).toBe('WRONG');
    expect(checkCode({ ...k, tries: MAX_TRIES }, '123456', now)).toBe('LOCKED');
    expect(checkCode(k, '123456', new Date('2026-12-21T00:00:00Z'))).toBe('EXPIRED');
    expect(checkCode({ ...k, kind: 'SPARE', validUntil: null }, '123456', new Date('2030-01-01'))).toBe('GIVE');
  });
});
