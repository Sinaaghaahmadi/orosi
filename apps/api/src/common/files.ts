import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { looksLike } from '../requests/requests.service.js';

/** A document: a photo or a scan as JPG, PNG or WebP, or a PDF. */
export const DOC_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const DOC_MAX_BYTES = 700 * 1024;

/** Decodes an uploaded document and checks that its first bytes match the declared type. */
export function readDoc(input: { mime: string; dataBase64: string }, what = 'سند'): { mime: string; bytes: Buffer; sha256: string } {
  if (!(DOC_MIME as readonly string[]).includes(input.mime)) throw new BadRequestException(`${what} باید عکس یا PDF باشد`);
  const bytes = Buffer.from(input.dataBase64, 'base64');
  const ok = input.mime === 'application/pdf' ? bytes.subarray(0, 5).toString('ascii') === '%PDF-' : looksLike(input.mime, bytes);
  if (!bytes.length || bytes.length > DOC_MAX_BYTES || !ok) throw new BadRequestException(`فایل ${what} درست نیست یا از ۷۰۰ کیلوبایت بزرگ‌تر است`);
  return { mime: input.mime, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}
