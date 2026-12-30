'use client';
import { useEffect, useMemo, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, ErrorNote, Row, Skeleton } from '@/components/ui';
import { api, ApiError, type BuildingSummary, type LatticeMonth } from '@/lib/api';
import { faDigits, monthName, periodLabel, toman } from '@/lib/format';
import { jalaliMonthLength } from '@/lib/month-length';
import { asciiDigits, tomanToRial } from '@/lib/input';
import { useSession } from '@/lib/session';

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
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<IssueResult | null>(null);

  useEffect(() => {
    if (!buildingId) return;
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
  const maxDay = target ? jalaliMonthLength(target.year + Number(target.month === 12), target.month % 12 + 1) : 31;
  const day = /^[0-9۰-۹٠-٩]{1,2}$/.test(dueDay.trim()) ? Number(asciiDigits(dueDay)) : NaN;
  const dayOk = Number.isInteger(day) && day >= 1 && day <= maxDay;
  const reserveTotal = useMemo(() => (reserveRial && summary ? (BigInt(reserveRial) * BigInt(summary.unitCount)).toString() : null), [reserveRial, summary]);
  const valid = !!operatingRial && !!reserveRial && dayOk && !!target && (summary?.unitCount ?? 0) > 0;
  const nextMonth = target ? (target.month === 12 ? 1 : target.month + 1) : null;

  const issue = async () => {
    if (!valid || busy || !buildingId || !target || !operatingRial || !reserveRial) return;
    setBusy(true); setError(null);
    try {
      const r = await api<IssueResult>(`/buildings/${buildingId}/charges`, { json: { year: target.year, month: target.month, operatingTotalRial: operatingRial, reservePerUnitRial: reserveRial, dueDay: day } });
      setDone(r); setConfirm(false);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); setConfirm(false); }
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
              <input id="op" inputMode="numeric" value={operating} disabled={busy} onChange={(e) => { setConfirm(false); setOperating(e.target.value); }} placeholder="مثلاً ۲۵۰۰۰۰۰۰۰" />
              <span className="hint">به نسبت متراژ بین واحدها تقسیم می‌شود.{operatingRial ? ` ${toman(operatingRial)} تومان` : ''}</span>
            </div>
            <div className="field num">
              <label htmlFor="rs">سهم صندوق ذخیره برای هر واحد (تومان)</label>
              <input id="rs" inputMode="numeric" value={reserve} disabled={busy} onChange={(e) => { setConfirm(false); setReserve(e.target.value); }} />
              <span className="hint">برای همه‌ی واحدها برابر است.{reserveTotal && reserveTotal !== '0' ? ` جمع: ${toman(reserveTotal)} تومان` : ''}</span>
            </div>
            <div className="field num">
              <label htmlFor="due">مهلت پرداخت: روز چندم {nextMonth ? monthName(nextMonth) : 'ماه بعد'}</label>
              <input id="due" inputMode="numeric" value={dueDay} disabled={busy} onChange={(e) => { setConfirm(false); setDueDay(e.target.value); }} />
              <span className="hint">صورت‌حساب هنگام بستن ماه صادر می‌شود و تا پایان این روز در مهلت است.</span>
            </div>
            {operating && !operatingRial ? <div className="banner crit">مبلغ را به تومان و فقط با رقم وارد کنید.</div> : null}
            {!dayOk ? <div className="banner crit">روز مهلت باید عددی از ۱ تا {faDigits(maxDay)} باشد.</div> : null}
            {!confirm ? (
              <button className="btn" type="button" disabled={!valid} onClick={() => setConfirm(true)}>بررسی و صدور</button>
            ) : (
              <Card className="sunk">
                <b>صدور شارژ {periodLabel(target.year, target.month)} برگشت‌پذیر نیست.</b>
                <span className="lbl">برای هر واحد یک سند شارژ در دفتر ثبت می‌شود. اصلاح بعدی فقط با سند معکوس ممکن است و هر ماه فقط یک بار شارژ صادر می‌شود.</span>
                <button className="btn sec" type="button" autoFocus onClick={() => setConfirm(false)}>انصراف</button>
                <button className="btn" type="button" disabled={busy || !valid} onClick={() => void issue()}>{busy ? '…' : 'صدور شارژ'}</button>
              </Card>
            )}
          </Card>
        )}
      </main>
    </>
  );
}
