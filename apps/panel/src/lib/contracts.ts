import type { ContractKind, ContractStatus } from './api';
import { faDigits } from './format';

export const KIND: Record<ContractKind, string> = { SERVICE: 'قرارداد نگهداری', INSURANCE: 'بیمه‌نامه', LICENSE: 'پروانه و گواهی' };
export const CATEGORY: Record<string, string> = {
  elevator: 'آسانسور', pump: 'موتورخانه و پمپ', fire: 'اطفای حریق', cleaning: 'نظافت', security: 'نگهبانی و دوربین', garden: 'فضای سبز', building: 'ساختمان', other: 'سایر',
};
export const CYCLE: Record<string, string> = { MONTH: 'ماهانه', YEAR: 'سالانه', TOTAL: 'کل دوره' };
export const STATUS: Record<ContractStatus, { label: string; tone: string }> = {
  ACTIVE: { label: 'برقرار', tone: 'ok' },
  ENDING: { label: 'رو به پایان', tone: 'warn' },
  LAPSED: { label: 'تمام شده', tone: 'crit' },
  RENEWED: { label: 'تمدید شد', tone: 'neutral' },
  ENDED: { label: 'پایان یافت', tone: 'neutral' },
};

/** «۱۲ روز مانده», «امروز تمام می‌شود», «۳ روز گذشته» */
export function leftFa(days: number) {
  if (days === 0) return 'امروز تمام می‌شود';
  if (days < 0) return `${faDigits(-days)} روز از پایان گذشته`;
  if (days > 60) return `${faDigits(Math.round(days / 30))} ماه مانده`;
  return `${faDigits(days)} روز مانده`;
}
