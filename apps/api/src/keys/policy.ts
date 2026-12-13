/** Wrong codes said at the desk before the code stops working and only an override (with a reason) remains. */
export const MAX_TRIES = 5;
/** Keys one unit has at the desk or on the way at once */
export const KEYS_PER_UNIT = 5;
/** How long a handoff key waits for its person by default, and at most (days) */
export const HANDOFF_DAYS = 7;
export const HANDOFF_MAX_DAYS = 30;

/** «۱۲۳ ۴۵۶» / "123-456" → "123456" */
export const cleanCode = (s: string | undefined) => (s ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');

/**
 * What the desk may do with a held key when someone says a code:
 * GIVE (right code, still valid), WRONG, LOCKED (too many wrong codes), EXPIRED (a handoff past its day: ask the unit).
 */
export function checkCode(k: { code: string; tries: number; kind: 'HANDOFF' | 'SPARE'; validUntil: Date | null }, said: string, now = new Date()) {
  if (k.tries >= MAX_TRIES) return 'LOCKED' as const;
  if (cleanCode(said) !== k.code) return 'WRONG' as const;
  if (k.kind === 'HANDOFF' && k.validUntil && k.validUntil.getTime() < now.getTime()) return 'EXPIRED' as const;
  return 'GIVE' as const;
}
