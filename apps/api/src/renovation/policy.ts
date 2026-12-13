import { JALALI_MONTHS_FA, faDigits, toJalali } from '../common/jalali.js';

export const DAY = 24 * 3600_000;
const TEHRAN = 210 * 60_000;

export const SCOPES = ['DEMOLITION', 'PLUMBING', 'ELECTRICAL', 'FLOORING', 'KITCHEN_BATH', 'WINDOWS', 'PAINT', 'OTHER'] as const;
export type Scope = (typeof SCOPES)[number];
export const SCOPE_FA: Record<Scope, string> = {
  DEMOLITION: 'تخریب', PLUMBING: 'لوله‌کشی', ELECTRICAL: 'برق‌کشی', FLOORING: 'کف', KITCHEN_BATH: 'آشپزخانه و سرویس', WINDOWS: 'پنجره و نما', PAINT: 'نقاشی', OTHER: 'سایر',
};
/** Noisy work: the floors above and below hear it, so they are told. */
export const LOUD: Scope[] = ['DEMOLITION', 'FLOORING', 'KITCHEN_BATH', 'WINDOWS'];

/** The longest one permit runs; a longer job asks again. */
export const MAX_DAYS = 90;
/** Work happens between these hours at the widest (Tehran). */
export const EARLIEST = '07:00';
export const LATEST = '20:00';
/** Open permits one unit holds at once */
export const OPEN_PER_UNIT = 2;

export type Phase = 'REQUESTED' | 'UPCOMING' | 'ACTIVE' | 'OVERDUE' | 'REJECTED' | 'CANCELED' | 'DONE';

const tehranDay = (d: Date) => Math.floor((d.getTime() + TEHRAN) / DAY);
/** "2026-12-20" → the start of that Tehran day */
export const dayStart = (ymd: string) => new Date(`${ymd}T00:00:00+03:30`);
export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dayStart(s).getTime());
export const isHm = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Inclusive Tehran days a permit covers */
export const spanDays = (startsOn: Date, endsOn: Date) => tehranDay(endsOn) - tehranDay(startsOn) + 1;

/**
 * Where an approved permit stands today: UPCOMING before its first day, ACTIVE through its last, OVERDUE after it
 * while nobody has closed it (the crew may still be coming). Every other status is itself.
 */
export function phase(p: { status: string; startsOn: Date; endsOn: Date }, now = new Date()): Phase {
  if (p.status !== 'APPROVED') return p.status as Phase;
  const today = tehranDay(now);
  if (today < tehranDay(p.startsOn)) return 'UPCOMING';
  if (today > tehranDay(p.endsOn)) return 'OVERDUE';
  return 'ACTIVE';
}

function tehranClock(now: Date) {
  const t = new Date(now.getTime() + TEHRAN);
  return { hm: `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`, friday: t.getUTCDay() === 5 };
}

/** May the crew work right now: an active permit, inside its daily hours, and not on a Friday. */
export function workingNow(p: { status: string; startsOn: Date; endsOn: Date; hoursFrom: string; hoursTo: string }, now = new Date()) {
  if (phase(p, now) !== 'ACTIVE') return false;
  const { hm, friday } = tehranClock(now);
  return !friday && hm >= p.hoursFrom && hm < p.hoursTo;
}

/** The units that hear a loud job: same block, the floor itself and the floors right above and below. */
export function neighbours<U extends { id: string; floor: number; block: string | null }>(all: U[], unit: U) {
  return all.filter((u) => u.id !== unit.id && (u.block ?? null) === (unit.block ?? null) && Math.abs(u.floor - unit.floor) <= 1);
}

/** «۲۹ آذر» */
export function jDay(d: Date) {
  const j = toJalali(d);
  return faDigits(`${j.jd} ${JALALI_MONTHS_FA[j.jm - 1]}`);
}
