import { faDigits, monthName } from '@/lib/format';
import type { LatticeMonth } from '@/lib/api';

/** شبکه‌ی سال: 12 Jalali months in 3×4. The only amber pane on the screen is the latest published month. */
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
          {!mini && <><span className="dot" /><b>{monthName(m.month)}</b><small>{stateFa[m.state] || ' '}</small></>}
        </button>
      ))}
    </div>
  );
}
