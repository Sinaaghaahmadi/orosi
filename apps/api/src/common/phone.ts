import { BadRequestException } from '@nestjs/common';

/** Iranian mobile numbers in any common spelling (Persian digits, 09…, 9…, +989…, 00989…) → E.164 (+989…). */
export function normalizePhone(raw: string): string {
  const ascii = raw.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[\s-]/g, '');
  if (/^09\d{9}$/.test(ascii)) return `+98${ascii.slice(1)}`;
  if (/^9\d{9}$/.test(ascii)) return `+98${ascii}`;
  if (/^\+989\d{9}$/.test(ascii)) return ascii;
  if (/^00989\d{9}$/.test(ascii)) return `+${ascii.slice(2)}`;
  throw new BadRequestException('شماره‌ی همراه معتبر نیست');
}
