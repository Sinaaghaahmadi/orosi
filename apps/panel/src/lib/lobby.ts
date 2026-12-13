/** Words and small helpers for «لابی‌من» and the inbox. Mirrors apps/api/src/lobby/lobby.service.ts. */
import type { VisitStatus } from './api';
import { faDigits } from './format';

export const VISIT_STATUS: Record<VisitStatus, { label: string; tone: 'info' | 'ok' | 'warn' | 'crit' | 'neutral' }> = {
  EXPECTED: { label: 'در راه', tone: 'info' },
  ASKING: { label: 'منتظر جواب واحد', tone: 'warn' },
  ADMITTED: { label: 'داخل ساختمان', tone: 'ok' },
  TURNED_AWAY: { label: 'راه داده نشد', tone: 'crit' },
  LEFT: { label: 'رفت', tone: 'neutral' },
  CANCELED: { label: 'لغو شد', tone: 'neutral' },
};
export const ANSWER_FA = { ADMIT: 'بفرستید بالا', WAIT: 'صبر کنند، می‌آیم', DECLINE: 'راه ندهید' } as const;
export const VISIT_KIND: { k: string; fa: string }[] = [
  { k: 'GUEST', fa: 'مهمان' },
  { k: 'DELIVERY', fa: 'پیک' },
  { k: 'SERVICE', fa: 'خدمات و تعمیرکار' },
  { k: 'OTHER', fa: 'دیگر' },
];
export const LOG_KIND = { note: { fa: 'یادداشت', tone: 'neutral' }, handover: { fa: 'تحویل شیفت', tone: 'info' }, incident: { fa: 'رویداد', tone: 'crit' } } as const;
/** Saturday first, as the API stores weekdays (0 = شنبه). */
export const WEEK_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
export const WEEK_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

const OFF = 210 * 60_000;
/** YYYY-MM-DD in Tehran, `plus` days from today */
export const tehranDay = (plus = 0) => new Date(Date.now() + OFF + plus * 86_400_000).toISOString().slice(0, 10);

/** «۵ دقیقه پیش», «۳ ساعت پیش», «دیروز», or a date */
export function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'همین حالا';
  if (m < 60) return `${faDigits(m)} دقیقه پیش`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${faDigits(h)} ساعت پیش`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'دیروز';
  if (d < 7) return `${faDigits(d)} روز پیش`;
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', timeZone: 'Asia/Tehran' }).format(new Date(iso));
}
export const clock = (iso: string) => new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(new Date(iso));
export const dayFa = (ymd: string) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`));
export const unitFa = (u: { number: string; block: string | null }) => `${u.block ? `بلوک ${u.block} · ` : ''}واحد ${faDigits(u.number)}`;
export const daysFa = (days: number[]) => (days.length === 0 || days.length === 7 ? 'هر روز' : [...days].sort().map((d) => WEEK_FA[d]).join('، '));
