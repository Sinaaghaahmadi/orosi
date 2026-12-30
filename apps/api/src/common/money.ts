/**
 * Money is integer rials. It crosses JSON as a decimal string (exact beyond 2^53)
 * and lives in the service layer as bigint. Never a JS number.
 */
export type Rial = bigint;

const RIAL_RE = /^-?\d{1,24}$/;

export function parseRial(input: unknown): Rial {
  if (typeof input === 'bigint') return input;
  if (typeof input === 'number' && !Number.isSafeInteger(input)) throw new RangeError('use a decimal string for large rial amounts');
  const s = typeof input === 'number' ? String(input) : typeof input === 'string' ? input.trim() : '';
  const ascii = s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٬,\s]/g, '');
  if (!RIAL_RE.test(ascii)) throw new RangeError(`invalid rial amount: ${String(input)}`);
  return BigInt(ascii);
}

export function rialToString(v: Rial | { toString(): string }): string {
  return typeof v === 'bigint' ? v.toString() : parseRial(v.toString()).toString();
}

/** Rial → toman as a decimal string; never rounds (48,500,005 rial → "4850000.5"). */
export function rialToToman(v: Rial): string {
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = abs / 10n;
  const frac = abs % 10n;
  return `${neg ? '-' : ''}${whole}${frac === 0n ? '' : '.' + frac}`;
}

export function sum(values: Iterable<Rial>): Rial {
  let t = 0n;
  for (const v of values) t += v;
  return t;
}

/** Split an amount by weights (e.g. unit areas) with exact remainder distribution. */
export function allocateByWeight(total: Rial, weights: bigint[]): Rial[] {
  if (weights.some((x) => x < 0n)) throw new RangeError('negative allocation weight');
  if (total < 0n) return allocateByWeight(-total, weights).map((share) => -share);
  const w = sum(weights);
  if (w <= 0n) throw new RangeError('weights must sum to a positive value');
  const shares = weights.map((x) => (total * x) / w);
  let remainder = total - sum(shares);
  // hand out the remainder one rial at a time to the largest weights
  const order = weights.map((x, i) => [x, i] as const).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] < b[0] ? 1 : -1));
  for (const [, i] of order) {
    if (remainder === 0n) break;
    shares[i] += 1n;
    remainder -= 1n;
  }
  return shares;
}

/** Rial → "۴٬۸۵۰٬۰۰۰" toman with Persian digits and separators, for messages. */
export function tomanFa(v: Rial | { toString(): string }): string {
  const t = BigInt(v.toString()) / 10n;
  return t.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '٬').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}
