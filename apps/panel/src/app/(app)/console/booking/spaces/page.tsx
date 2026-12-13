'use client';
import { useCallback, useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Audience, type BookingMode, type Facility, type FacilityKind, type HoursWindow } from '@/lib/api';
import { AUDIENCE, DAYS_FA, hoursSummary, KIND, tehranDate } from '@/lib/booking';
import { faDigits, jalaliDateTime } from '@/lib/format';
import { asciiDigits, tomanToRial } from '@/lib/input';
import { useSession } from '@/lib/session';

type Draft = {
  name: string; kind: FacilityKind; mode: BookingMode; capacity: string; slotMinutes: string; hours: HoursWindow[];
  advanceDays: string; cancelHours: string; weeklyCap: string; maxGuests: string; fee: string; deposit: string;
  needsApproval: boolean; debtGate: boolean; checkIn: boolean; strikeLimit: string; rules: string;
};
const all = [0, 1, 2, 3, 4, 5, 6];
const w = (days: number[], from: string, to: string, audience: Audience = 'ALL') => days.map((day) => ({ day, from, to, audience }));
/** Sensible starting points; every field stays editable. */
const PRESETS: Record<'POOL' | 'HALL' | 'GYM' | 'BBQ', Draft> = {
  POOL: { name: 'استخر', kind: 'POOL', mode: 'SHARED', capacity: '12', slotMinutes: '90', hours: [...w([0, 1, 2, 3, 4], '08:00', '12:30', 'WOMEN'), ...w([0, 1, 2, 3, 4], '17:00', '23:00', 'MEN'), ...w([5, 6], '10:00', '19:00', 'FAMILY')], advanceDays: '7', cancelHours: '6', weeklyCap: '3', maxGuests: '1', fee: '', deposit: '', needsApproval: false, debtGate: false, checkIn: true, strikeLimit: '3', rules: 'دوش گرفتن پیش از ورود الزامی است.' },
  HALL: { name: 'سالن اجتماعات', kind: 'HALL', mode: 'EXCLUSIVE', capacity: '60', slotMinutes: '240', hours: w(all, '10:00', '22:00'), advanceDays: '30', cancelHours: '48', weeklyCap: '1', maxGuests: '59', fee: '', deposit: '', needsApproval: true, debtGate: true, checkIn: false, strikeLimit: '2', rules: 'سالن تا پایان سانس تمیز تحویل شود.' },
  GYM: { name: 'باشگاه', kind: 'GYM', mode: 'SHARED', capacity: '8', slotMinutes: '60', hours: w(all, '06:00', '23:00'), advanceDays: '3', cancelHours: '2', weeklyCap: '0', maxGuests: '0', fee: '', deposit: '', needsApproval: false, debtGate: false, checkIn: false, strikeLimit: '3', rules: '' },
  BBQ: { name: 'باربیکیو پشت‌بام', kind: 'BBQ', mode: 'EXCLUSIVE', capacity: '15', slotMinutes: '180', hours: w([4, 5, 6], '16:00', '24:00'), advanceDays: '14', cancelHours: '24', weeklyCap: '1', maxGuests: '14', fee: '', deposit: '', needsApproval: false, debtGate: false, checkIn: false, strikeLimit: '3', rules: '' },
};

/** MB-02 Spaces: define what can be booked, when, and on what terms; close a space for a while. */
export default function SpacesPage() {
  return <StaffGate roles={['MANAGER', 'BOARD']} title="فضاهای تالار" back="/console/booking"><Spaces /></StaffGate>;
}

function Spaces() {
  const { buildingId } = useSession();
  const [list, setList] = useState<Facility[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [closure, setClosure] = useState({ date: tehranDate(1), from: '00:00', to: '24:00', days: '1', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const base = buildingId ? `/buildings/${buildingId}/facilities` : '';

  const load = useCallback(() => { if (base) api<Facility[]>(base).then(setList).catch((e) => setError(e.message)); }, [base]);
  useEffect(load, [load]);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true); setError(null); setOk(null);
    try { await fn(); setOk(done); load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const num = (s: string) => Number(asciiDigits(s) || '0');

  function save() {
    if (!draft) return;
    const fee = draft.fee.trim() ? tomanToRial(draft.fee, { allowZero: true }) : '0';
    const deposit = draft.deposit.trim() ? tomanToRial(draft.deposit, { allowZero: true }) : '0';
    if (fee === null || deposit === null) return setError('مبلغ را درست بنویسید');
    void run(async () => {
      await api(base, { json: {
        name: draft.name.trim(), kind: draft.kind, mode: draft.mode, capacity: num(draft.capacity), slotMinutes: num(draft.slotMinutes), hours: draft.hours,
        advanceDays: num(draft.advanceDays), cancelHours: num(draft.cancelHours), weeklyCap: num(draft.weeklyCap), maxGuests: num(draft.maxGuests),
        feeRial: fee, depositRial: deposit, needsApproval: draft.needsApproval, debtGate: draft.debtGate, checkIn: draft.checkIn, strikeLimit: num(draft.strikeLimit),
        ...(draft.rules.trim() ? { rules: draft.rules.trim() } : {}),
      } });
      setDraft(null);
    }, 'فضا ساخته شد و برای ساکنان باز است.');
  }

  function close(id: string) {
    const start = new Date(`${closure.date}T${closure.from === '24:00' ? '23:59' : closure.from}:00+03:30`);
    const endDate = tehranDate(num(closure.days) - 1, start.getTime());
    const end = new Date(`${endDate}T${closure.to === '24:00' ? '23:59' : closure.to}:00+03:30`);
    if (closure.to === '24:00') end.setMinutes(end.getMinutes() + 1);
    void run(async () => {
      const r = await api<{ canceled: number }>(`${base}/${id}/closures`, { json: { startAt: start.toISOString(), endAt: end.toISOString(), reason: closure.reason.trim() } });
      setClosing(null);
      setOk(r.canceled ? `بسته شد و ${faDigits(r.canceled)} رزرو لغو و با پیامک خبر داده شد.` : 'بسته شد.');
    }, 'بسته شد.');
  }

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setHour = (i: number, h: Partial<HoursWindow>) => setDraft((d) => (d ? { ...d, hours: d.hours.map((x, j) => (j === i ? { ...x, ...h } : x)) } : d));

  return (
    <>
      <TopBar title="فضاهای تالار" sub="ساعت‌ها، ظرفیت و قوانین" back="/console/booking" />
      <main className="screen">
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {error ? <ErrorNote message={error} /> : null}

        {list === null ? <Skeleton h={90} n={3} /> : list.map((f) => (
          <Card key={f.id}>
            <div className="head-row"><span className="cardh">{f.name}</span><span className={`chip ${f.active ? 'ok' : 'neutral'}`}>{f.active ? 'فعال' : 'غیرفعال'}</span></div>
            <p className="lbl" style={{ margin: 0 }}>{KIND[f.kind].fa} · {f.mode === 'SHARED' ? `${faDigits(f.capacity)} نفر هم‌زمان` : 'اختصاصی'} · سانس {faDigits(f.slotMinutes)} دقیقه{f.needsApproval ? ' · با تأیید' : ''}{f.debtGate ? ' · فقط واحدهای بی‌بدهی' : ''}{f.checkIn ? ' · ثبت ورود' : ''}</p>
            {hoursSummary(f.hours).map((h) => <small key={h} className="lbl" style={{ display: 'block' }}>{h}</small>)}
            {closing === f.id ? (
              <div className="form">
                <label className="field"><span>از تاریخ</span><input type="date" value={closure.date} onChange={(e) => setClosure({ ...closure, date: e.target.value })} /></label>
                <div className="grid2">
                  <label className="field"><span>از ساعت</span><input value={closure.from} onChange={(e) => setClosure({ ...closure, from: asciiDigits(e.target.value) })} /></label>
                  <label className="field"><span>تا ساعت</span><input value={closure.to} onChange={(e) => setClosure({ ...closure, to: asciiDigits(e.target.value) })} /></label>
                </div>
                <label className="field"><span>چند روز</span><input inputMode="numeric" value={closure.days} onChange={(e) => setClosure({ ...closure, days: e.target.value })} /></label>
                <label className="field"><span>دلیل (ساکنان می‌بینند)</span><input value={closure.reason} onChange={(e) => setClosure({ ...closure, reason: e.target.value })} placeholder="مثلاً: تعویض آب استخر" /></label>
                <div className="grid2">
                  <button className="btn sec" type="button" onClick={() => setClosing(null)}>انصراف</button>
                  <button className="btn crit" type="button" disabled={busy || closure.reason.trim().length < 3} onClick={() => close(f.id)}>بستن و لغو رزروها</button>
                </div>
              </div>
            ) : (
              <div className="grid2">
                <button className="btn sec" type="button" onClick={() => setClosing(f.id)}>بستن موقت</button>
                <button className="btn sec" type="button" disabled={busy} onClick={() => void run(() => api(`${base}/${f.id}`, { method: 'PATCH', json: { active: !f.active } }), f.active ? 'غیرفعال شد.' : 'فعال شد.')}>{f.active ? 'غیرفعال کردن' : 'فعال کردن'}</button>
              </div>
            )}
            {f.closures?.length ? f.closures.map((c) => <small key={c.id} className="lbl">بسته از {jalaliDateTime(c.startAt)} تا {jalaliDateTime(c.endAt)}: {c.reason}</small>) : null}
          </Card>
        ))}

        {draft ? (
          <Card>
            <p className="lbl cardh">فضای تازه</p>
            <div className="form">
              <label className="field"><span>نام</span><input value={draft.name} onChange={(e) => set('name', e.target.value)} /></label>
              <div className="seg" role="group" aria-label="نوع رزرو">
                <button type="button" aria-pressed={draft.mode === 'SHARED'} onClick={() => set('mode', 'SHARED')}>سانس مشترک</button>
                <button type="button" aria-pressed={draft.mode === 'EXCLUSIVE'} onClick={() => set('mode', 'EXCLUSIVE')}>اختصاصی</button>
              </div>
              <div className="grid2">
                <label className="field num"><span>{draft.mode === 'SHARED' ? 'ظرفیت هم‌زمان' : 'حداکثر نفرات'}</span><input inputMode="numeric" value={draft.capacity} onChange={(e) => set('capacity', e.target.value)} /></label>
                <label className="field num"><span>طول سانس (دقیقه)</span><input inputMode="numeric" value={draft.slotMinutes} onChange={(e) => set('slotMinutes', e.target.value)} /></label>
                <label className="field num"><span>رزرو تا چند روز جلوتر</span><input inputMode="numeric" value={draft.advanceDays} onChange={(e) => set('advanceDays', e.target.value)} /></label>
                <label className="field num"><span>لغو رایگان تا (ساعت قبل)</span><input inputMode="numeric" value={draft.cancelHours} onChange={(e) => set('cancelHours', e.target.value)} /></label>
                <label className="field num"><span>سهم هفتگی هر واحد (۰ = آزاد)</span><input inputMode="numeric" value={draft.weeklyCap} onChange={(e) => set('weeklyCap', e.target.value)} /></label>
                <label className="field num"><span>مهمان همراه</span><input inputMode="numeric" value={draft.maxGuests} onChange={(e) => set('maxGuests', e.target.value)} /></label>
                <label className="field num"><span>هزینه (تومان)</span><input inputMode="numeric" value={draft.fee} placeholder="رایگان" onChange={(e) => set('fee', e.target.value)} /></label>
                <label className="field num"><span>ودیعه (تومان)</span><input inputMode="numeric" value={draft.deposit} placeholder="ندارد" onChange={(e) => set('deposit', e.target.value)} /></label>
              </div>
              <p className="lbl" style={{ margin: 0 }}>ساعت‌ها</p>
              {draft.hours.map((h, i) => (
                <div key={i} className="hour-row">
                  <select value={h.day} onChange={(e) => setHour(i, { day: Number(e.target.value) })}>{DAYS_FA.map((d, j) => <option key={d} value={j}>{d}</option>)}</select>
                  <input value={h.from} aria-label="از" onChange={(e) => setHour(i, { from: asciiDigits(e.target.value) })} />
                  <input value={h.to} aria-label="تا" onChange={(e) => setHour(i, { to: asciiDigits(e.target.value) })} />
                  <select value={h.audience} onChange={(e) => setHour(i, { audience: e.target.value as Audience })}>{(Object.keys(AUDIENCE) as Audience[]).map((a) => <option key={a} value={a}>{AUDIENCE[a].fa}</option>)}</select>
                  <button type="button" aria-label="حذف" onClick={() => set('hours', draft.hours.filter((_, j) => j !== i))}>×</button>
                </div>
              ))}
              <button className="btn sec" type="button" onClick={() => set('hours', [...draft.hours, { day: 0, from: '08:00', to: '20:00', audience: 'ALL' }])}>+ بازهٔ دیگر</button>
              <label className="check"><input type="checkbox" checked={draft.needsApproval} onChange={(e) => set('needsApproval', e.target.checked)} /> هر رزرو با تأیید مدیر</label>
              <label className="check"><input type="checkbox" checked={draft.debtGate} onChange={(e) => set('debtGate', e.target.checked)} /> فقط واحدهایی که شارژ سررسیدشده ندارند</label>
              <label className="check"><input type="checkbox" checked={draft.checkIn} onChange={(e) => set('checkIn', e.target.checked)} /> نگهبان یا سرایدار ورود را ثبت می‌کند (بی‌ورود = غیبت)</label>
              <label className="field num"><span>توقف رزرو پس از چند غیبت در ۶۰ روز (۰ = هرگز)</span><input inputMode="numeric" value={draft.strikeLimit} onChange={(e) => set('strikeLimit', e.target.value)} /></label>
              <label className="field"><span>قوانین (هر خط یک بند؛ ساکن پیش از رزرو می‌پذیرد)</span><textarea value={draft.rules} onChange={(e) => set('rules', e.target.value)} /></label>
              <div className="grid2">
                <button className="btn sec" type="button" onClick={() => setDraft(null)}>انصراف</button>
                <button className="btn" type="button" disabled={busy || draft.name.trim().length < 2 || !draft.hours.length} onClick={save}>ساختن فضا</button>
              </div>
            </div>
          </Card>
        ) : (
          <Card>
            <p className="lbl cardh">فضای تازه</p>
            <p className="lbl" style={{ margin: 0 }}>یک الگو انتخاب کنید و بعد هر چیزی را عوض کنید.</p>
            <div className="filters">
              {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((k) => <button key={k} type="button" onClick={() => setDraft({ ...PRESETS[k] })}>{KIND[k].fa}</button>)}
            </div>
          </Card>
        )}
      </main>
    </>
  );
}
