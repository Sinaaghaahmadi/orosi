/**
 * Iranian private plates read «12 ب 345 - 67»: two digits, a letter, three digits, and the two-digit region.
 * Every spelling the residents type (Persian or Arabic digits, spaces, dashes, «ایران») becomes one canonical
 * key, «12ب345-67», so a lookup at the gate finds the car however it was written down.
 */
export const PLATE_LETTERS = ['الف', 'ب', 'پ', 'ت', 'ث', 'ج', 'چ', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'ژ', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ک', 'گ', 'ل', 'م', 'ن', 'و', 'ه', 'ی', 'D', 'S'] as const;

const FA = '۰۱۲۳۴۵۶۷۸۹';
const AR = '٠١٢٣٤٥٦٧٨٩';

export function normalizePlate(input: string): string | null {
  let s = input
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)))
    .replace(/ايران|ایران|iran/gi, '')
    .replace(/ك/g, 'ک')
    .replace(/[يى]/g, 'ی')
    .replace(/[\s\-_|.]/g, '')
    .toUpperCase();
  // «الف» is the one letter written with three characters
  const m = /^(\d{2})(الف|[^\d])(\d{3})(\d{2})$/.exec(s);
  if (!m) return null;
  const letter = m[2] === 'ا' ? 'الف' : m[2];
  if (!(PLATE_LETTERS as readonly string[]).includes(letter)) return null;
  s = `${m[1]}${letter}${m[3]}-${m[4]}`;
  return s;
}

export const HOLD_MAX_HOURS = 24;
export const HOLD_AHEAD_DAYS = 7;
/** upcoming guest holds a unit may have at once, so a few units cannot take every guest space */
export const HOLDS_PER_UNIT = 2;
export const VEHICLES_PER_UNIT = 4;
/** «blocking» alerts one person may send in an hour */
export const ALERTS_PER_HOUR = 3;

export const overlaps = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;
