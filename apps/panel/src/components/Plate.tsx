'use client';
import { faDigits } from '@/lib/format';
import { asciiDigits } from '@/lib/input';

export const PLATE_LETTERS = ['ب', 'الف', 'پ', 'ت', 'ث', 'ج', 'چ', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'ژ', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ک', 'گ', 'ل', 'م', 'ن', 'و', 'ه', 'ی', 'D', 'S'];
export type PlateParts = { a: string; l: string; b: string; r: string };
export const emptyPlate: PlateParts = { a: '', l: 'ب', b: '', r: '' };
export const plateOf = (p: PlateParts) => (p.a.length === 2 && p.b.length === 3 && p.r.length === 2 ? `${p.a}${p.l}${p.b}-${p.r}` : null);

/** An Iranian plate as it looks: «۱۲ ب ۳۴۵ | ایران ۶۷», read left to right like the real one. */
export function PlateView({ plate }: { plate: string }) {
  const m = /^(\d{2})(\D+)(\d{3})-(\d{2})$/.exec(plate);
  if (!m) return <bdi className="plate">{plate}</bdi>;
  return (
    <span className="plate" dir="ltr" aria-label={`پلاک ${faDigits(m[1])} ${m[2]} ${faDigits(m[3])} ایران ${faDigits(m[4])}`}>
      <span className="ir" aria-hidden="true">I.R.<br />IRAN</span>
      <b>{faDigits(m[1])}</b><b className="l">{m[2]}</b><b>{faDigits(m[3])}</b>
      <span className="rg"><small>ایران</small><b>{faDigits(m[4])}</b></span>
    </span>
  );
}

/** The four boxes of a plate, in the plate's own order. */
export function PlateInput({ value, onChange, idPrefix }: { value: PlateParts; onChange: (p: PlateParts) => void; idPrefix: string }) {
  const num = (s: string, n: number) => asciiDigits(s).replace(/\D/g, '').slice(0, n);
  return (
    <div className="plate-in" dir="ltr" role="group" aria-label="پلاک">
      <input id={`${idPrefix}-a`} aria-label="دو رقم اول" inputMode="numeric" value={faDigits(value.a)} onChange={(e) => onChange({ ...value, a: num(e.target.value, 2) })} placeholder="۱۲" />
      <select aria-label="حرف" value={value.l} onChange={(e) => onChange({ ...value, l: e.target.value })}>{PLATE_LETTERS.map((l) => <option key={l} value={l}>{l}</option>)}</select>
      <input aria-label="سه رقم" inputMode="numeric" value={faDigits(value.b)} onChange={(e) => onChange({ ...value, b: num(e.target.value, 3) })} placeholder="۳۴۵" />
      <span className="rg"><small>ایران</small><input aria-label="کد شهر" inputMode="numeric" value={faDigits(value.r)} onChange={(e) => onChange({ ...value, r: num(e.target.value, 2) })} placeholder="۶۷" /></span>
    </div>
  );
}
