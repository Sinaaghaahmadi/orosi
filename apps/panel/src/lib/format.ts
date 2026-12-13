/** Display helpers. Persian digits, ٬ grouping, rial → toman without rounding, Jalali dates. */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export const faDigits = (s: string | number) => String(s).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

function group(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
}

/** "48500000" rial → "۴٬۸۵۰٬۰۰۰" (toman). 48500005 → "۴٬۸۵۰٬۰۰۰٫۵". Exact on strings, no Number. */
export function toman(rial: string): string {
  const neg = rial.startsWith('-');
  const digits = rial.replace(/^-/, '').replace(/^0+(?=\d)/, '');
  const whole = digits.length > 1 ? digits.slice(0, -1) : '0';
  const frac = digits.slice(-1);
  const out = group(whole) + (frac !== '0' ? '٫' + frac : '');
  return (neg ? '−' : '') + faDigits(out);
}

/** Compact for dashboards only: "4127500000" → "۴۱۲٫۷ م" (million toman) / "۲٫۴۱ میلیارد". Never for statements or ledgers. */
export function tomanCompact(rial: string): string {
  const t = BigInt(rial) / 10n;
  const abs = t < 0n ? -t : t;
  if (abs >= 1_000_000_000n) return faDigits((Number(abs) / 1e9).toFixed(2).replace(/\.?0+$/, '').replace('.', '٫')) + ' میلیارد';
  if (abs >= 1_000_000n) return faDigits((Number(abs) / 1e6).toFixed(1).replace(/\.0$/, '').replace('.', '٫')) + ' میلیون';
  return toman(rial);
}

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const monthName = (m: number) => MONTHS[m - 1];
export const periodLabel = (y: number, m: number) => `${MONTHS[m - 1]} ${faDigits(y)}`;

export function jalaliDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }): string {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-arabext', { timeZone: 'Asia/Tehran', ...opts }).format(new Date(iso));
}
export function jalaliDateTime(iso: string): string {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-arabext', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export const STATUS_FA: Record<string, { label: string; tone: 'info' | 'ok' | 'warn' | 'crit' | 'neutral' }> = {
  DUE: { label: 'در مهلت پرداخت', tone: 'info' },
  PARTIAL: { label: 'پرداخت جزئی', tone: 'warn' },
  PAID: { label: 'پرداخت‌شده', tone: 'ok' },
  OVERDUE: { label: 'سررسیدگذشته', tone: 'crit' },
  PENDING: { label: 'در انتظار تأیید', tone: 'warn' },
  APPROVED: { label: 'تأییدشده', tone: 'ok' },
  REJECTED: { label: 'تأییدنشده', tone: 'crit' },
  POSTED: { label: 'ثبت‌شده در دفتر', tone: 'ok' },
  OPEN: { label: 'در جریان', tone: 'info' },
  CLOSING: { label: 'در حال بستن', tone: 'warn' },
  CLOSED: { label: 'بسته‌شده', tone: 'neutral' },
};

export const FUND_FA: Record<string, string> = { OPERATING: 'جاری', RESERVE: 'ذخیره', SPECIAL: 'ویژه' };
export const ROLE_FA: Record<string, string> = { OWNER: 'مالک', TENANT: 'مستأجر', PROXY: 'نماینده', BOARD: 'هیئت‌مدیره', MANAGER: 'مدیر ساختمان', ACCOUNTANT: 'حسابدار', STAFF: 'کارکنان', LOBBY: 'لابی‌من', TECHNICIAN: 'تکنسین', ADMIN: 'ادمین ارسی' };
/** Ledger account codes in plain Persian; an unknown code is shown as it is. */
const ACCOUNT_FA: Record<string, string> = { bank: 'حساب بانک', receivable: 'بدهی واحدها', charges: 'درآمد شارژ', contributions: 'سهم مالکان', 'equity:opening': 'مانده‌ی آغاز' };
export const accountName = (code: string) => ACCOUNT_FA[code] ?? (code.startsWith('expense:') ? 'هزینه' : code);
/** Areas arrive as decimals ("210.00"); whole numbers lose the zeros. */
export const area = (m2: string) => faDigits(m2.replace(/\.0+(?!\d)/, '').replace('.', '٫'));
export const KIND_FA: Record<string, string> = { OPENING: 'مانده‌ی آغاز', CHARGE: 'شارژ', PAYMENT: 'پرداخت', EXPENSE: 'هزینه', REVERSAL: 'سند معکوس', ADJUSTMENT: 'اصلاح' };

/** 12.5 → «۱۲٫۵» with the Persian decimal sign */
export const pctFa = (x: number) => faDigits(String(x).replace('.', '٫'));
