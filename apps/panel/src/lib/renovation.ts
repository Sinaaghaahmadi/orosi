import type { PermitPhase } from './api';
import { faDigits, jalaliDate } from './format';

export const SCOPE: Record<string, string> = {
  DEMOLITION: 'تخریب', PLUMBING: 'لوله‌کشی', ELECTRICAL: 'برق‌کشی', FLOORING: 'کف', KITCHEN_BATH: 'آشپزخانه و سرویس', WINDOWS: 'پنجره و نما', PAINT: 'نقاشی', OTHER: 'سایر',
};
/** noisy work: the floors above and below are told when it is approved */
export const LOUD = ['DEMOLITION', 'FLOORING', 'KITCHEN_BATH', 'WINDOWS'];
export const PHASE: Record<PermitPhase, { label: string; tone: string }> = {
  REQUESTED: { label: 'در انتظار تصمیم', tone: 'warn' },
  UPCOMING: { label: 'تأییدشده', tone: 'info' },
  ACTIVE: { label: 'در حال کار', tone: 'ok' },
  OVERDUE: { label: 'مهلت گذشته', tone: 'crit' },
  REJECTED: { label: 'رد شد', tone: 'neutral' },
  CANCELED: { label: 'لغو شد', tone: 'neutral' },
  DONE: { label: 'تمام شد', tone: 'neutral' },
};
/** «۲۹ آذر تا ۸ دی · ۸ تا ۱۷» */
export const spanFa = (p: { startsOn: string; endsOn: string; hoursFrom: string; hoursTo: string }) =>
  `${jalaliDate(p.startsOn)} تا ${jalaliDate(p.endsOn)} · ساعت ${faDigits(p.hoursFrom)} تا ${faDigits(p.hoursTo)}`;
/** a JalaliDate value (Tehran midnight instant) → "2026-12-20" */
export const ymdOf = (iso: string) => new Date(new Date(iso).getTime() + 210 * 60_000 + 3600_000).toISOString().slice(0, 10);
