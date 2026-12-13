/** Words, tones and Tehran-time helpers for «تالار». Mirrors apps/api/src/booking/policy.ts. */
import type { Audience, BookingStatus, FacilityKind, HoursWindow } from './api';
import { faDigits } from './format';

export const KIND: Record<FacilityKind, { fa: string; glyph: string }> = {
  POOL: { fa: 'استخر', glyph: 'اس' },
  HALL: { fa: 'سالن اجتماعات', glyph: 'سا' },
  GYM: { fa: 'باشگاه', glyph: 'با' },
  SAUNA: { fa: 'سونا', glyph: 'سو' },
  BBQ: { fa: 'باربیکیو', glyph: 'بب' },
  ROOF: { fa: 'روف‌گاردن', glyph: 'رو' },
  GUEST: { fa: 'سوئیت مهمان', glyph: 'مه' },
  OTHER: { fa: 'فضای دیگر', glyph: 'فض' },
};
export const AUDIENCE: Record<Audience, { fa: string; tone: 'info' | 'warn' | 'ok' | 'neutral' }> = {
  ALL: { fa: 'همه', tone: 'neutral' },
  WOMEN: { fa: 'بانوان', tone: 'warn' },
  MEN: { fa: 'آقایان', tone: 'info' },
  FAMILY: { fa: 'خانوادگی', tone: 'ok' },
};
export const BOOK_STATUS: Record<BookingStatus, { label: string; tone: 'info' | 'ok' | 'warn' | 'crit' | 'neutral' }> = {
  PENDING: { label: 'در انتظار تأیید', tone: 'warn' },
  CONFIRMED: { label: 'قطعی', tone: 'ok' },
  WAITLIST: { label: 'صف انتظار', tone: 'info' },
  CANCELED: { label: 'لغو شد', tone: 'neutral' },
  REJECTED: { label: 'رد شد', tone: 'crit' },
  ATTENDED: { label: 'استفاده شد', tone: 'ok' },
  NO_SHOW: { label: 'غیبت', tone: 'crit' },
};
export const DAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

const OFF = 210 * 60_000;
const DAY = 86_400_000;
/** Tehran calendar date (YYYY-MM-DD) `plus` days from now. */
export const tehranDate = (plus = 0, from = Date.now()) => new Date(from + plus * DAY + OFF).toISOString().slice(0, 10);
/** 0 = Saturday … 6 = Friday */
export const weekdayOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 1) % 7;
};
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-arabext', { timeZone: 'Asia/Tehran', ...opts });
export const hhmm = (iso: string) => fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
export const dayNum = (date: string) => fmt({ day: 'numeric' }).format(new Date(`${date}T12:00:00+03:30`));
export const monthOf = (date: string) => fmt({ month: 'long' }).format(new Date(`${date}T12:00:00+03:30`));
export const whenFa = (iso: string) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso)) + '، ساعت ' + hhmm(iso);
export const span = (a: string, b: string) => `${hhmm(a)} تا ${hhmm(b)}`;

/** "شنبه تا چهارشنبه ۸ تا ۱۲:۳۰ (بانوان)" — a weekly schedule in a few short lines. */
export function hoursSummary(hours: HoursWindow[]): string[] {
  const groups = new Map<string, number[]>();
  for (const h of hours) {
    const k = `${h.from}|${h.to}|${h.audience}`;
    groups.set(k, [...(groups.get(k) ?? []), h.day]);
  }
  return [...groups.entries()].map(([k, days]) => {
    const [from, to, aud] = k.split('|');
    days.sort((a, b) => a - b);
    const run = days.every((d, i) => i === 0 || d === days[i - 1] + 1);
    const dayText = days.length === 7 ? 'هر روز' : run && days.length > 2 ? `${DAYS_FA[days[0]]} تا ${DAYS_FA[days.at(-1)!]}` : days.map((d) => DAYS_FA[d]).join('، ');
    const t = (s: string) => faDigits(s.replace(/^0/, '').replace(/:00$/, ''));
    return `${dayText} ${t(from)} تا ${t(to)}${aud !== 'ALL' ? ` · ${AUDIENCE[aud as Audience].fa}` : ''}`;
  });
}
