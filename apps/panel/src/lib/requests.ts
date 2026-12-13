/** Words and tones for repairs, cleaning and other requests ("رسیدگی"). Mirrors apps/api/src/requests/policy.ts. */
import type { RequestKind, RequestPriority, RequestStatus } from './api';

export const KIND_FA: Record<RequestKind, string> = { REPAIR: 'تعمیر', CLEANING: 'نظافت', OTHER: 'سایر' };

export const CATEGORIES: Record<RequestKind, { id: string; fa: string }[]> = {
  REPAIR: [
    { id: 'plumbing', fa: 'لوله‌کشی و آب' },
    { id: 'electrical', fa: 'برق و روشنایی' },
    { id: 'elevator', fa: 'آسانسور' },
    { id: 'hvac', fa: 'گرمایش و سرمایش' },
    { id: 'door', fa: 'در، قفل و پنجره' },
    { id: 'facade', fa: 'نما و سقف' },
    { id: 'security', fa: 'دوربین و درِ ورودی' },
    { id: 'pool', fa: 'استخر و سونا' },
    { id: 'other', fa: 'سایر' },
  ],
  CLEANING: [
    { id: 'common', fa: 'لابی و راهروها' },
    { id: 'stairs', fa: 'راه‌پله' },
    { id: 'parking', fa: 'پارکینگ' },
    { id: 'pool', fa: 'استخر' },
    { id: 'garbage', fa: 'زباله' },
    { id: 'pest', fa: 'سم‌پاشی' },
    { id: 'other', fa: 'سایر' },
  ],
  OTHER: [
    { id: 'noise', fa: 'سروصدا' },
    { id: 'parking', fa: 'جای پارک' },
    { id: 'lost', fa: 'گمشده و پیداشده' },
    { id: 'suggestion', fa: 'پیشنهاد' },
    { id: 'other', fa: 'سایر' },
  ],
};
export const categoryFa = (kind: RequestKind, id: string) => CATEGORIES[kind].find((c) => c.id === id) ?? { id, fa: id };

export const PRIORITY_FA: Record<RequestPriority, { label: string; hint: string; tone: string }> = {
  URGENT: { label: 'فوری', hint: 'تا ۴ ساعت', tone: 'crit' },
  HIGH: { label: 'زیاد', hint: 'تا ۲۴ ساعت', tone: 'warn' },
  NORMAL: { label: 'معمولی', hint: 'تا ۳ روز', tone: 'info' },
  LOW: { label: 'کم', hint: 'تا ۷ روز', tone: 'neutral' },
};

export const REQ_STATUS: Record<RequestStatus, { label: string; tone: string }> = {
  RECEIVED: { label: 'دریافت شد', tone: 'info' },
  REVIEWING: { label: 'در حال بررسی', tone: 'warn' },
  ASSIGNED: { label: 'ارجاع شد', tone: 'warn' },
  DONE: { label: 'انجام شد', tone: 'ok' },
  CLOSED: { label: 'بسته شد', tone: 'neutral' },
  CANCELED: { label: 'لغو شد', tone: 'neutral' },
};

/** The path a request walks, for the progress line. */
export const STEPS: RequestStatus[] = ['RECEIVED', 'REVIEWING', 'ASSIGNED', 'DONE', 'CLOSED'];

/** "۳ ساعت دیگر" / "۲ روز گذشته": time to (or past) a due moment, in Persian. */
export function dueIn(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now;
  const abs = Math.abs(ms);
  const h = Math.round(abs / 3600_000);
  const fa = (n: number) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const span = h < 1 ? 'کمتر از یک ساعت' : h < 48 ? `${fa(h)} ساعت` : `${fa(Math.round(h / 24))} روز`;
  return ms >= 0 ? `${span} مانده` : `${span} دیرتر از مهلت`;
}

/** Shrinks a photo in the browser to a JPEG under the server's limit (600 KB), longest side at most 1600 px. */
export async function shrinkPhoto(file: File, maxBytes = 580 * 1024): Promise<{ mime: string; dataBase64: string; preview: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (let q = 0.85; q >= 0.4; q -= 0.1) {
    const url = canvas.toDataURL('image/jpeg', q);
    const b64 = url.slice(url.indexOf(',') + 1);
    if ((b64.length * 3) / 4 <= maxBytes) return { mime: 'image/jpeg', dataBase64: b64, preview: url };
  }
  throw new Error('عکس بیش از حد بزرگ است');
}
