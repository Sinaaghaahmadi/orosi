import { describe, expect, it } from 'vitest';
import { normalizePlate, overlaps } from './policy.js';

describe('plates', () => {
  it('reads every common spelling as one key', () => {
    expect(normalizePlate('12 ب 345 - 67')).toBe('12ب345-67');
    expect(normalizePlate('۱۲ب۳۴۵ ایران ۶۷')).toBe('12ب345-67');
    expect(normalizePlate('12-ب-345-67')).toBe('12ب345-67');
    expect(normalizePlate('٢٢ ي ٤٥٦ ٧٨')).toBe('22ی456-78');
    expect(normalizePlate('33 الف 111 44')).toBe('33الف111-44');
    expect(normalizePlate('44 d 222 10')).toBe('44D222-10');
  });
  it('refuses what is not a plate', () => {
    expect(normalizePlate('12 X 345 67')).toBeNull();
    expect(normalizePlate('1 ب 345 67')).toBeNull();
    expect(normalizePlate('12 ب 34 67')).toBeNull();
    expect(normalizePlate('')).toBeNull();
  });
  it('holds overlap only when they share time', () => {
    const h = (a: number, b: number) => ({ startsAt: new Date(a * 3600_000), endsAt: new Date(b * 3600_000) });
    expect(overlaps(h(10, 12), h(11, 13))).toBe(true);
    expect(overlaps(h(10, 12), h(12, 14))).toBe(false);
  });
});
