/** Jalali ⇄ Gregorian by arithmetic (the 33-year rule used by Iran's calendar for 1178–1633 AP). */

const div = (a: number, b: number) => Math.floor(a / b);

export function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  jy += 1595;
  let days = -355668 + 365 * jy + div(jy, 33) * 8 + div((jy % 33) + 3, 4) + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) { gy += 100 * div(--days, 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) { gy += div(days - 1, 365); days = (days - 1) % 365; }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const ml = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  for (; gm <= 12 && gd > ml[gm]; gm++) gd -= ml[gm];
  return [gy, gm, gd];
}

/** The Jalali year, month and day of an instant, in Tehran. */
export function jalaliParts(d: Date): [number, number, number] {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return [get('year'), get('month'), get('day')];
}

export const jalaliMonthDays = (jy: number, jm: number) => (jm <= 6 ? 31 : jm <= 11 ? 30 : isJalaliLeap(jy) ? 30 : 29);
/** Esfand has a 30th day only in a leap year: otherwise «30 Esfand» falls on Nowruz of the next year. */
function isJalaliLeap(jy: number) {
  return jalaliToGregorian(jy, 12, 30).join() !== jalaliToGregorian(jy + 1, 1, 1).join();
}

/** A Jalali day as the ISO instant of Tehran midnight. */
export function jalaliIso(jy: number, jm: number, jd: number) {
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  return new Date(`${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}T00:00:00+03:30`).toISOString();
}
