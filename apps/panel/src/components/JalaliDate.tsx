'use client';
import { faDigits, monthName } from '@/lib/format';
import { jalaliIso, jalaliMonthDays, jalaliParts } from '@/lib/jalali';

/** A Jalali day picked with three selects (day, month, year); the value is the ISO instant of Tehran midnight. */
export function JalaliDate({ id, label, value, onChange, years }: { id: string; label: string; value: string | null; onChange: (iso: string) => void; years: number[] }) {
  // nothing picked yet: the selects show «—», and the first choice fills the other two from today
  const [ty, tm, td] = jalaliParts(new Date());
  const [y, m, d] = value ? jalaliParts(new Date(new Date(value).getTime() + 3600_000)) : [years.includes(ty) ? ty : years[0], tm, td];
  const set = (ny: number, nm: number, nd: number) => onChange(jalaliIso(ny, nm, Math.min(nd, jalaliMonthDays(ny, nm))));
  const blank = value ? null : <option value="">—</option>;
  return (
    <div className="field">
      <span id={id}>{label}</span>
      <div className="jdate" role="group" aria-labelledby={id}>
        <select aria-label="روز" value={value ? d : ''} onChange={(e) => set(y, m, Number(e.target.value))}>
          {blank}
          {Array.from({ length: jalaliMonthDays(y, m) }, (_, i) => <option key={i} value={i + 1}>{faDigits(i + 1)}</option>)}
        </select>
        <select aria-label="ماه" value={value ? m : ''} onChange={(e) => set(y, Number(e.target.value), d)}>
          {blank}
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}
        </select>
        <select aria-label="سال" value={value ? y : ''} onChange={(e) => set(Number(e.target.value), m, d)}>
          {blank}
          {years.map((yy) => <option key={yy} value={yy}>{faDigits(yy)}</option>)}
        </select>
      </div>
    </div>
  );
}
