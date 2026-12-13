import type { ContractKind } from '../generated/prisma/enums.js';

export const DAY = 24 * 3600_000;
export const CATEGORIES = ['elevator', 'pump', 'fire', 'cleaning', 'security', 'garden', 'building', 'other'] as const;
export const CYCLES = ['MONTH', 'YEAR', 'TOTAL'] as const;
export const KIND_FA: Record<ContractKind, string> = { SERVICE: 'قرارداد', INSURANCE: 'بیمه‌نامه', LICENSE: 'پروانه' };

export type ContractStatus = 'ACTIVE' | 'ENDING' | 'LAPSED' | 'RENEWED' | 'ENDED';

/**
 * Where a contract stands, from its dates alone:
 * ENDED (stopped early) and RENEWED (a newer one follows it) are settled; otherwise it LAPSED after its end day,
 * is ENDING inside its notice window, or ACTIVE. The end day itself still counts as covered (Tehran day).
 */
export function contractStatus(c: { endsOn: Date; noticeDays: number; endedAt: Date | null; renewed: boolean }, now = new Date()): ContractStatus {
  if (c.endedAt) return 'ENDED';
  if (c.renewed) return 'RENEWED';
  const left = daysLeft(c.endsOn, now);
  if (left < 0) return 'LAPSED';
  if (left <= c.noticeDays) return 'ENDING';
  return 'ACTIVE';
}

const TEHRAN = 210 * 60_000;
const tehranDay = (d: Date) => Math.floor((d.getTime() + TEHRAN) / DAY);

/** Whole Tehran days from today to the end day: 0 on the end day itself, negative once it has passed. */
export function daysLeft(endsOn: Date, now = new Date()) {
  return tehranDay(endsOn) - tehranDay(now);
}

/** A licence or a policy that has run out is a safety and liability matter; a service contract is a nuisance. */
export const urgentWhenLapsed = (kind: ContractKind) => kind !== 'SERVICE';
