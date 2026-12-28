'use client';
import { useEffect, useMemo, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, ErrorNote, Row, Skeleton } from '@/components/ui';
import { api, ApiError, type BuildingSummary, type LatticeMonth } from '@/lib/api';
import { faDigits, monthName, periodLabel, toman } from '@/lib/format';
import { asciiDigits, tomanToRial } from '@/lib/input';
import { useSession } from '@/lib/session';

type AllocationMethod = 'AREA' | 'EQUAL' | 'PERSON' | 'PARKING' | 'USAGE';
interface AllocationUnit { id: string; number: string; areaM2: string; residentCount: number | null; activeParkingSpots: number }
interface AllocationComponent { method: AllocationMethod; percent: number; unitValues: Record<string, string> }
interface ChargeUnit { unitId: string; number: string; operatingRial: string; reserveRial: string; amountRial: string; breakdown: { method: AllocationMethod; percent: number; amountRial: string }[] }
interface ChargePreview { previewHash: string; dueDate: string; requestedDueDay: number; appliedDueDay: number; dueDayAdjusted: boolean; operatingTotalRial: string; reserveTotalRial: string; totalRial: string; units: ChargeUnit[] }
interface IssueResult { periodId: string; dueDate: string; units: { unitId: string; number: string; amountRial: string }[] }

/** MP-03 Issue the month's charge: operating total shared by area, reserve contribution equal per unit. Manager only. */
export default function ChargesPage() {
  return <StaffGate roles={['MANAGER']} title="صدور شارژ ماهانه"><IssueCharges /></StaffGate>;
}

function IssueCharges() {
  const { buildingId } = useSession();
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [target, setTarget] = useState<{ year: number; month: number } | null>(null);
  const [operating, setOperating] = useState('');
  const [reserve, setReserve] = useState('0');
  const [dueDay, setDueDay] = useState('15');
  const [allocationUnits, setAllocationUnits] = useState<AllocationUnit[]>([]);
  const [components, setComponents] = useState<AllocationComponent[]>([{ method: 'AREA', percent: 100, unitValues: {} }]);
  const [preview, setPreview] = useState<ChargePreview | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<IssueResult | null>(null);

  useEffect(() => {
    if (!buildingId) return;
    api<AllocationUnit[]>(`/buildings/${buildingId}/charges/units`).then(setAllocationUnits).catch((e) => setError(e.message));
    api<BuildingSummary>(`/buildings/${buildingId}`)
      .then(async (s) => {
        setSummary(s);
        // the month to charge: the open month, else the month after the latest closed one, else the current month
        if (s.openPeriod) return setTarget({ year: s.openPeriod.year, month: s.openPeriod.month });
        if (s.latestClosed) {
          const { year, month } = s.latestClosed;
          return setTarget(month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 });
        }
        const l = await api<{ year: number; months: LatticeMonth[] }>(`/buildings/${buildingId}/periods`);
        const now = l.months.filter((m) => m.state !== 'future').at(-1) ?? l.months[0];
        setTarget({ year: now.year, month: now.month });
      })
      .catch((e) => setError(e.message));
  }, [buildingId]);

  const operatingRial = tomanToRial(operating);
  const reserveRial = tomanToRial(reserve, { allowZero: true });
  const day = Number(asciiDigits(dueDay));
  const dayOk = Number.isInteger(day) && day >= 1 && day <= 31;
  const reserveTotal = useMemo(() => (reserveRial && summary ? (BigInt(reserveRial) * BigInt(summary.unitCount)).toString() : null), [reserveRial, summary]);
  const allocationTotal = components.reduce((total, component) => total + component.percent, 0);
  const allocationValid = components.length >= 1 && components.length <= 5 && allocationTotal === 100 && components.every((component) => {
    if (component.method === 'PERSON') return allocationUnits.length === (summary?.unitCount ?? -1) && allocationUnits.every((u) => /^[0-9]{1,6}$/.test(component.unitValues[u.id] ?? '')) && allocationUnits.some((u) => Number(component.unitValues[u.id]) > 0);
    if (component.method === 'USAGE') return allocationUnits.length === (summary?.unitCount ?? -1) && allocationUnits.every((u) => /^[0-9]{1,12}([.][0-9]{1,3})?$/.test(component.unitValues[u.id] ?? '')) && allocationUnits.some((u) => Number(component.unitValues[u.id]) > 0);
    if (component.method === 'PARKING') return allocationUnits.some((u) => u.activeParkingSpots > 0);
    if (component.method === 'AREA') return allocationUnits.some((u) => Number(u.areaM2) > 0);
    return true;
  });
  const valid = !!operatingRial && !!reserveRial && dayOk && !!target && (summary?.unitCount ?? 0) > 0 && allocationValid;
  const nextMonth = target ? (target.month === 12 ? 1 : target.month + 1) : null;

  const chargeInput = () => ({ year: target!.year, month: target!.month, operatingTotalRial: operatingRial!, reservePerUnitRial: reserveRial!, dueDay: day, allocationComponents: components.map(({ method, percent, unitValues }) => ({ method, percent, ...(method === 'PERSON' || method === 'USAGE' ? { unitValues } : {}) })) });

  const previewCharge = async () => {
    if (!buildingId || !target || !operatingRial || !reserveRial) return;
    setBusy(true); setError(null);
    try {
      const r = await api<ChargePreview>(`/buildings/${buildingId}/charges/preview`, { json: chargeInput() });
      setPreview(r); setConfirm(false);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  const issue = async () => {
    if (!buildingId || !target || !operatingRial || !reserveRial || !preview) return;
    setBusy(true); setError(null);
    try {
      const r = await api<IssueResult>(`/buildings/${buildingId}/charges`, { json: { ...chargeInput(), previewHash: preview.previewHash } });
      setDone(r); setConfirm(false);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); setConfirm(false); setPreview(null); }
    finally { setBusy(false); }
  };

  if (done && target) {
    const total = done.units.reduce((a, u) => a + BigInt(u.amountRial), 0n).toString();
    return (
      <>
        <TopBar title="صدور شارژ ماهانه" back="/console" />
        <main className="screen">
          <div className="banner ok" role="status">شارژ {periodLabel(target.year, target.month)} برای {faDigits(done.units.length)} واحد صادر شد.</div>
          <Card><span className="lbl cardh">جمع شارژ</span><Amount rial={total} size="title" /></Card>
          <Card><span className="lbl cardh">سهم هر واحد</span><div className="list">{done.units.map((u) => <Row key={u.unitId} title={`واحد ${faDigits(u.number)}`} trailing={<Amount rial={u.amountRial} size="table" />} />)}</div></Card>
        </main>
      </>
    );
  }

  return (
    <>
      <TopBar title="صدور شارژ ماهانه" sub={summary?.name} back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {!summary || !target ? <Skeleton h={300} /> : (
          <Card className="form">
            <span className="lbl cardh">شارژ {periodLabel(target.year, target.month)} · {faDigits(summary.unitCount)} واحد</span>
            {summary.unitCount === 0 ? <div className="banner info">ساختمان هنوز واحدی ندارد. ابتدا از «واحدها و افراد» واحد اضافه کنید.</div> : null}
            <div className="field num">
              <label htmlFor="op">جمع هزینه‌های جاری این ماه (تومان)</label>
              <input id="op" inputMode="numeric" value={operating} onChange={(e) => { setOperating(e.target.value); setPreview(null); setConfirm(false); }} placeholder="مثلاً ۲۵۰۰۰۰۰۰۰" />
              <span className="hint">طبق معیار یا ترکیب معیارهای انتخاب‌شده بین واحدها تقسیم می‌شود.{operatingRial ? ` ${toman(operatingRial)} تومان` : ''}</span>
            </div>
            <div className="field num">
              <label htmlFor="rs">سهم صندوق ذخیره برای هر واحد (تومان)</label>
              <input id="rs" inputMode="numeric" value={reserve} onChange={(e) => { setReserve(e.target.value); setPreview(null); setConfirm(false); }} />
              <span className="hint">برای همه‌ی واحدها برابر است.{reserveTotal && reserveTotal !== '0' ? ` جمع: ${toman(reserveTotal)} تومان` : ''}</span>
            </div>
            <div className="field">
              <label>روش تقسیم هزینه‌های جاری</label>
              <span className="hint">می‌توانید هزینه را بین چند معیار ترکیب کنید؛ درصد سهم معیارها باید دقیقاً ۱۰۰ باشد. روش انتخابی باید با مصوبه یا توافق معتبر ساختمان منطبق باشد؛ هزینه‌های مرتبط با متراژ و هزینه‌های غیرمرتبط را جداگانه دسته‌بندی کنید.</span>
              {components.map((component, index) => (
                <Card key={index} className="sunk">
                  <div className="field">
                    <label htmlFor={`method-${index}`}>معیار {faDigits(index + 1)}</label>
                    <select id={`method-${index}`} value={component.method} onChange={(e) => {
                      const method = e.target.value as AllocationMethod;
                      setComponents((current) => current.map((item, i) => i === index ? { ...item, method, unitValues: method === 'PERSON' ? Object.fromEntries(allocationUnits.map((unit) => [unit.id, unit.residentCount === null ? '' : String(unit.residentCount)])) : {} } : item));
                      setPreview(null); setConfirm(false);
                    }}>
                      <option value="AREA">بر اساس متراژ</option>
                      <option value="EQUAL">مساوی بین واحدها</option>
                      <option value="PERSON">بر اساس تعداد نفرات</option>
                      <option value="PARKING">بر اساس پارکینگ اختصاصی</option>
                      <option value="USAGE">بر اساس میزان مصرف (آب، گاز، برق و...)</option>
                    </select>
                  </div>
                  <div className="field num">
                    <label htmlFor={`percent-${index}`}>سهم این معیار از هزینه جاری (درصد)</label>
                    <input id={`percent-${index}`} inputMode="numeric" value={String(component.percent)} onChange={(e) => {
                      const value = Number(asciiDigits(e.target.value));
                      setComponents((current) => current.map((item, i) => i === index ? { ...item, percent: Number.isInteger(value) ? value : 0 } : item));
                      setPreview(null); setConfirm(false);
                    }} />
                  </div>
                  {component.method === 'PERSON' || component.method === 'USAGE' ? (
                    <div className="list">
                      <span className="hint">{component.method === 'PERSON' ? 'تعداد ساکنان ثبت‌شده برای هر واحد به‌صورت پیش‌فرض درج شده؛ اگر تغییر کرده، اصلاح کنید. نقش‌های کاربری معادل تعداد ساکنان نیستند.' : 'عدد مصرف هر واحد را از قرائت کنتور یا صورت‌جلسه وارد کنید.'}</span>
                      {allocationUnits.map((unit) => (
                        <div className="field num" key={unit.id}>
                          <label htmlFor={`unit-${index}-${unit.id}`}>واحد {faDigits(unit.number)} · {component.method === 'PERSON' ? 'نفر' : 'میزان مصرف'}</label>
                          <input id={`unit-${index}-${unit.id}`} inputMode="decimal" value={component.unitValues[unit.id] ?? ''} onChange={(e) => {
                            const value = asciiDigits(e.target.value).replace(',', '.');
                            setComponents((current) => current.map((item, i) => i === index ? { ...item, unitValues: { ...item.unitValues, [unit.id]: value } } : item));
                            setPreview(null); setConfirm(false);
                          }} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {component.method === 'PARKING' ? <div className="list"><span className="hint">تعداد پارکینگ‌های اختصاصی فعال از اطلاعات ثبت‌شده ساختمان محاسبه می‌شود.</span>{allocationUnits.map((unit) => <Row key={unit.id} title={`واحد ${faDigits(unit.number)}`} sub={`${faDigits(unit.activeParkingSpots)} جای پارک فعال`} />)}</div> : null}
                  {components.length > 1 ? <button className="btn sec" type="button" onClick={() => { setComponents((current) => current.filter((_, i) => i !== index)); setPreview(null); setConfirm(false); }}>حذف این معیار</button> : null}
                </Card>
              ))}
              <span className={allocationTotal === 100 ? 'hint' : 'banner crit'}>مجموع درصد معیارها: {faDigits(allocationTotal)}٪ {allocationTotal === 100 ? '✓' : '؛ باید دقیقاً ۱۰۰ باشد.'}</span>
              {components.length < 5 ? <button className="btn sec" type="button" onClick={() => {
                const remaining = Math.max(0, 100 - allocationTotal);
                setComponents((current) => [...current, { method: 'EQUAL', percent: remaining || 1, unitValues: {} }]);
                setPreview(null); setConfirm(false);
              }}>افزودن معیار ترکیبی</button> : null}
            </div>
            <div className="field num">
              <label htmlFor="due">مهلت پرداخت: روز چندم {nextMonth ? monthName(nextMonth) : 'ماه بعد'}</label>
              <input id="due" inputMode="numeric" value={dueDay} onChange={(e) => { setDueDay(e.target.value); setPreview(null); setConfirm(false); }} />
              <span className="hint">صورت‌حساب هنگام بستن ماه صادر می‌شود و تا پایان این روز در مهلت است.</span>
            </div>
            {operating && !operatingRial ? <div className="banner crit">مبلغ را به تومان و فقط با رقم وارد کنید.</div> : null}
            {!dayOk ? <div className="banner crit">روز مهلت باید عددی از ۱ تا ۳۱ باشد.</div> : null}
            {!preview ? (
              <button className="btn" type="button" disabled={!valid || busy} onClick={() => void previewCharge()}>{busy ? 'در حال محاسبه…' : 'پیش‌نمایش سهم واحدها'}</button>
            ) : (
              <>
                <Card className="sunk">
                  <span className="lbl cardh">پیش‌نمایش پیش از ثبت</span>
                  <Row title="جمع هزینه جاری" trailing={<Amount rial={preview.operatingTotalRial} size="table" />} />
                  <Row title="جمع صندوق ذخیره" trailing={<Amount rial={preview.reserveTotalRial} size="table" />} />
                  <Row title="جمع کل قابل صدور" trailing={<Amount rial={preview.totalRial} size="table" />} />
                  <span className="hint">مهلت پرداخت: روز {faDigits(preview.appliedDueDay)} ماه بعد</span>
                  {preview.dueDayAdjusted ? <div className="banner info">روز درخواستی {faDigits(preview.requestedDueDay)} در ماه بعد وجود ندارد؛ مهلت به آخرین روز ماه ({faDigits(preview.appliedDueDay)}) منتقل می‌شود.</div> : null}
                  <div className="list">
                    {preview.units.map((u) => (
                      <Row key={u.unitId} title={`واحد ${faDigits(u.number)}`} sub={`جاری: ${toman(u.operatingRial)} · ذخیره: ${toman(u.reserveRial)} · ${u.breakdown.map((b) => (b.method === 'AREA' ? 'متراژ' : b.method === 'EQUAL' ? 'مساوی' : b.method === 'PERSON' ? 'نفرات' : b.method === 'PARKING' ? 'پارکینگ' : 'مصرف') + ' ' + faDigits(b.percent) + '٪: ' + toman(b.amountRial)).join('؛ ')}`} trailing={<Amount rial={u.amountRial} size="table" />} />
                    ))}
                  </div>
                  <button className="btn sec" type="button" onClick={() => { setPreview(null); setConfirm(false); }}>بازگشت و ویرایش</button>
                  {!confirm ? <button className="btn" type="button" onClick={() => setConfirm(true)}>تأیید نهایی</button> : (
                    <div className="banner info" role="alert">
                      <b>صدور شارژ برگشت‌ناپذیر است.</b>
                      <span>مجموع و سهم تک‌تک واحدها را بررسی کرده‌اید؟ ثبت فقط پس از تأیید شما انجام می‌شود.</span>
                      <button className="btn" type="button" disabled={busy} onClick={() => void issue()}>{busy ? 'در حال ثبت…' : 'صدور شارژ برای همه واحدها'}</button>
                    </div>
                  )}
                </Card>
              </>
            )}
          </Card>
        )}
      </main>
    </>
  );
}
