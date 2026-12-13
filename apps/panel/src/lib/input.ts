/** Form input helpers. Money is typed in whole tomans and sent as a decimal string of rials, never a JS number. */

const FA = '۰۱۲۳۴۵۶۷۸۹';
const AR = '٠١٢٣٤٥٦٧٨٩';

/** Persian/Arabic digits → ASCII; thousands separators (٬ , space) removed. */
export function asciiDigits(s: string): string {
  return s
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)))
    .replace(/[٬,\s_]/g, '');
}

/** "۴٬۵۰۰٬۰۰۰" (toman) → "45000000" (rial), or null when it is not a whole positive number of tomans. */
export function tomanToRial(input: string, { allowZero = false } = {}): string | null {
  const t = asciiDigits(input).replace(/^0+(?=\d)/, '');
  if (!/^\d{1,22}$/.test(t)) return null;
  if (!allowZero && /^0+$/.test(t)) return null;
  return t === '0' ? '0' : `${t}0`;
}

/** SHA-256 of a file, as lowercase hex (evidence fingerprint). */
export async function sha256File(file: File): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
