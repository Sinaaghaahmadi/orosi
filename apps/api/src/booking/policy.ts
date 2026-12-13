/**
 * «تالار» rules that need no database: Tehran wall-clock slots, the booking week, and who may do what.
 * Iran has kept UTC+03:30 all year since 2022, so a fixed offset is exact and keeps the math pure.
 */
import type { BookingMode, BookingStatus, Role } from '../generated/prisma/enums.js';

export const TEHRAN_OFFSET_MS = 210 * 60_000;
export const DAY = 86_400_000;
export const STRIKE_WINDOW_DAYS = 60;
export const AUDIENCES = ['ALL', 'WOMEN', 'MEN', 'FAMILY'] as const;
export type Audience = (typeof AUDIENCES)[number];
export const AUDIENCE_FA: Record<Audience, string> = { ALL: 'همه', WOMEN: 'بانوان', MEN: 'آقایان', FAMILY: 'خانوادگی' };

export interface HoursWindow {
  /** 0 = Saturday … 6 = Friday */
  day: number;
  from: string;
  to: string;
  audience: Audience;
}

/** Statuses that hold a place in a session. */
export const HOLDING: BookingStatus[] = ['PENDING', 'CONFIRMED', 'ATTENDED'];
export const MANAGE_ROLES: Role[] = ['MANAGER', 'BOARD', 'ADMIN'];
export const DESK_ROLES: Role[] = [...MANAGE_ROLES, 'STAFF', 'LOBBY'];
export const canManage = (roles: Role[]) => roles.some((r) => MANAGE_ROLES.includes(r));
export const atDesk = (roles: Role[]) => roles.some((r) => DESK_ROLES.includes(r));

const HHMM = /^([01]\d|2[0-4]):([0-5]\d)$/;
export const minutesOf = (hhmm: string) => {
  const m = HHMM.exec(hhmm);
  if (!m) throw new Error(`bad time ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
};

/** Validates a weekly schedule: known days and audiences, from < to, no overlapping windows on a day. */
export function checkHours(hours: unknown): HoursWindow[] | string {
  if (!Array.isArray(hours) || !hours.length || hours.length > 50) return 'ساعت‌های کاری را وارد کنید';
  const out: HoursWindow[] = [];
  for (const h of hours as Record<string, unknown>[]) {
    const day = Number(h?.day);
    const audience = (h?.audience ?? 'ALL') as Audience;
    if (!Number.isInteger(day) || day < 0 || day > 6) return 'روز هفته نامعتبر است';
    if (!AUDIENCES.includes(audience)) return 'نوع سانس نامعتبر است';
    if (typeof h.from !== 'string' || typeof h.to !== 'string' || !HHMM.test(h.from) || !HHMM.test(h.to)) return 'ساعت را به شکل ۰۸:۰۰ بنویسید';
    if (minutesOf(h.from) >= minutesOf(h.to)) return 'ساعت پایان باید بعد از شروع باشد';
    out.push({ day, from: h.from, to: h.to, audience });
  }
  for (const a of out)
    for (const b of out)
      if (a !== b && a.day === b.day && minutesOf(a.from) < minutesOf(b.to) && minutesOf(b.from) < minutesOf(a.to)) return 'دو بازه در یک روز هم‌پوشانی دارند';
  return out;
}

/** Tehran calendar date (YYYY-MM-DD) of an instant. */
export function tehranDate(t: Date) {
  return new Date(t.getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10);
}
/** Instant of a Tehran wall-clock time on a Tehran date. */
export function tehranInstant(date: string, minutes: number) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + minutes * 60_000 - TEHRAN_OFFSET_MS);
}
/** 0 = Saturday … 6 = Friday, for a Tehran date. */
export function weekday(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 1) % 7;
}
/** Start (Saturday 00:00 Tehran) of the booking week that holds t. */
export function weekStart(t: Date) {
  const date = tehranDate(t);
  return new Date(tehranInstant(date, 0).getTime() - weekday(date) * DAY);
}

export interface Slot {
  startAt: Date;
  endAt: Date;
  audience: Audience;
}
/** The sessions a schedule opens on one Tehran date. A slot never runs past its window's end. */
export function slotsOn(date: string, hours: HoursWindow[], slotMinutes: number): Slot[] {
  const day = weekday(date);
  const out: Slot[] = [];
  for (const h of hours.filter((x) => x.day === day).sort((a, b) => minutesOf(a.from) - minutesOf(b.from)))
    for (let m = minutesOf(h.from); m + slotMinutes <= minutesOf(h.to); m += slotMinutes)
      out.push({ startAt: tehranInstant(date, m), endAt: tehranInstant(date, m + slotMinutes), audience: h.audience });
  return out;
}

/** Whether `people` more fit in a session that already holds `held` people in `bookings` bookings. */
export function fits(mode: BookingMode, capacity: number, held: { people: number; bookings: number }, people: number) {
  return mode === 'EXCLUSIVE' ? held.bookings === 0 && people <= capacity : held.people + people <= capacity;
}

export const STATUS_FA: Record<BookingStatus, string> = {
  PENDING: 'در انتظار تأیید',
  CONFIRMED: 'قطعی',
  WAITLIST: 'در صف انتظار',
  CANCELED: 'لغو شد',
  REJECTED: 'رد شد',
  ATTENDED: 'حاضر شد',
  NO_SHOW: 'غیبت',
};
