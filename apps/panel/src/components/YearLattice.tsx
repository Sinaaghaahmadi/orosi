import { faDigits, monthName } from '@/lib/format';
import type { LatticeMonth } from '@/lib/api';
import { ZODIAC } from './Emblem';

/** شبکه‌ی سال: 12 Jalali months as an orosi of zodiac panes. Closed months are lit glass; the latest published one glows gold. */
export function YearLattice({ months, year, onPick, mini = false }: { months: LatticeMonth[]; year: number; onPick?: (m: LatticeMonth) => void; mini?: boolean }) {
  const stateFa: Record<LatticeMonth['state'], string> = { none: '', future: '', open: 'در جریان', closing: 'در حال بستن', closed: 'بسته‌شده', latest: 'منتشرشده' };
  return (
    <div className={`lattice ${mini ? 'mini' : ''}`} role="group" aria-label={`شبکه‌ی سال ${faDigits(year)}`}>
      {months.map((m) => (
        <button
          key={m.month}
          type="button"
          className={`pane ${m.state}`}
          disabled={!onPick || !m.periodId}
          onClick={() => onPick?.(m)}
          aria-label={`${monthName(m.month)} ${faDigits(year)}${stateFa[m.state] ? '، ' + stateFa[m.state] : ''}`}
        >
          {!mini && <><svg viewBox="0 0 40 40" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ZODIAC[m.month - 1] }} /><b>{monthName(m.month)}</b><small>{stateFa[m.state] || ' '}</small></>}
        </button>
      ))}
    </div>
  );
}
