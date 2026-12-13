/**
 * Plan prices, in tomans per unit per month. The only place the numbers live:
 * change them here and the page, the calculator and both languages follow.
 */
export const PLAN_RATES = [15_000, 25_000, 35_000] as const;

/** Payment terms: months paid at once and the discount, in percent, that buys. */
export const TERMS = [
  { months: 3, off: 0 },
  { months: 6, off: 5 },
  { months: 12, off: 10 },
] as const;

export const UNITS = { min: 2, max: 2000, initial: 24 } as const;

/** Free months before any payment. */
export const FREE_MONTHS = 2;

export type Quote = { perUnit: number; monthly: number; upfront: number };

/** What a building of `units` pays on a plan at `rate` for a term with `off` percent discount, in whole tomans. */
export function quote(rate: number, units: number, term: { months: number; off: number }): Quote {
  const perUnit = Math.round((rate * (100 - term.off)) / 100);
  const monthly = perUnit * units;
  return { perUnit, monthly, upfront: monthly * term.months };
}

/** A unit count from what was typed (Persian or Latin digits), held inside the allowed range. */
export function clampUnits(raw: string): number {
  const n = Number(
    raw.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/\D/g, ''),
  );
  if (!Number.isFinite(n) || n < UNITS.min) return UNITS.min;
  return Math.min(n, UNITS.max);
}
