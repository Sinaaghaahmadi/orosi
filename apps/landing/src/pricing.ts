import pricing from '../public/night/pricing.js';

export const PLAN_RATES = pricing.rates;
export const TERMS = pricing.terms;
export const UNITS = pricing.units;
export const FREE_MONTHS = pricing.freeMonths;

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
