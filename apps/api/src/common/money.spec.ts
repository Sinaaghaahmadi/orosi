import { describe, expect, it } from 'vitest';
import { allocateByWeight, parseRial, rialToToman } from './money.js';
import { assertBalanced } from '../journal/journal.service.js';
import { jalaliMonthLength, toGregorian, toJalali } from './jalali.js';

describe('money', () => {
  it('parses Persian digits and separators', () => {
    expect(parseRial('۴۸٬۵۰۰٬۰۰۰')).toBe(48_500_000n);
    expect(parseRial('48,500,000')).toBe(48_500_000n);
  });
  it('rejects fractions and junk', () => {
    expect(() => parseRial('12.5')).toThrow();
    expect(() => parseRial('abc')).toThrow();
  });
  it('never rounds rial → toman', () => {
    expect(rialToToman(48_500_005n)).toBe('4850000.5');
    expect(rialToToman(48_500_000n)).toBe('4850000');
  });
  it('is exact beyond 2^53', () => {
    expect(parseRial('123456789012345678901').toString()).toBe('123456789012345678901');
  });
  it('allocates by weight exactly', () => {
    const shares = allocateByWeight(1000n, [1n, 1n, 1n]);
    expect(shares.reduce((a, b) => a + b, 0n)).toBe(1000n);
    expect(shares).toEqual([334n, 333n, 333n]);
  });
});

describe('journal balance', () => {
  it('accepts a balanced per-fund entry', () => {
    expect(() => assertBalanced([
      { fund: 'OPERATING', account: 'bank', debitRial: 10n },
      { fund: 'OPERATING', account: 'receivable', creditRial: 10n },
      { fund: 'RESERVE', account: 'bank', debitRial: 5n },
      { fund: 'RESERVE', account: 'receivable', creditRial: 5n },
    ])).not.toThrow();
  });
  it('rejects cross-fund balancing', () => {
    expect(() => assertBalanced([
      { fund: 'OPERATING', account: 'bank', debitRial: 10n },
      { fund: 'RESERVE', account: 'receivable', creditRial: 10n },
    ])).toThrow();
  });
  it('rejects two-sided lines', () => {
    expect(() => assertBalanced([
      { fund: 'OPERATING', account: 'bank', debitRial: 10n, creditRial: 10n },
      { fund: 'OPERATING', account: 'x', creditRial: 0n, debitRial: 0n },
    ])).toThrow();
  });
});

describe('jalali', () => {
  it('maps Aban 1405 boundaries', () => {
    expect(toGregorian(1405, 8, 1).toISOString().slice(0, 10)).toBe('2026-10-23');
    expect(toGregorian(1405, 9, 15).toISOString().slice(0, 10)).toBe('2026-12-06');
    expect(jalaliMonthLength(1405, 12)).toBe(29);
  });
  it('converts a Gregorian date in Tehran time', () => {
    const j = toJalali(new Date('2026-10-23T12:00:00Z'));
    expect([j.jy, j.jm, j.jd]).toEqual([1405, 8, 1]);
  });
});

describe('whole-toman allocation', () => {
  it('scales toman shares back to rials that are multiples of 10', () => {
    const shares = allocateByWeight(365_000_000n / 10n, [21000n, 16500n, 21000n]).map((t) => t * 10n);
    expect(shares.every((s) => s % 10n === 0n)).toBe(true);
    expect(shares.reduce((a, b) => a + b, 0n)).toBe(365_000_000n);
  });
});

it('reverses weighted bulk bills exactly, including residual rials', () => {
  for (const n of [3, 10, 1000]) {
    const weights = Array.from({length:n}, (_, i) => BigInt(i % 7 + 1));
    const total = 123456789012345678901n;
    const shares = allocateByWeight(total, weights);
    expect(shares.reduce((a,b) => a+b, 0n)).toBe(total);
    expect(allocateByWeight(-total, weights)).toEqual(shares.map(x => -x));
  }
  expect(() => allocateByWeight(10n, [-1n, 2n])).toThrow();
  expect(() => parseRial(Number.MAX_SAFE_INTEGER + 1)).toThrow();
});
