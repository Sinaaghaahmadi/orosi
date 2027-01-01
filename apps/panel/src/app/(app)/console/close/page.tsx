'use client';
import { useCallback, useEffect, useState } from 'react';
import { Retry } from '@/components/Retry';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Seal, Skeleton } from '@/components/ui';
import { YearLattice } from '@/components/YearLattice';
import { api, ApiError, type BuildingSummary, type LatticeMonth, type Report } from '@/lib/api';
import { ROLE_FA, faDigits, FUND_FA, periodLabel, toman } from '@/lib/format';
import { useSession } from '@/lib/session';

/** AP-09/AP-10 (mobile companion): preview the open period, lock it, publish at Orosi Hour. */
export default function ClosePage() {
  const { buildingId } = useSession();
  return <StaffGate roles={['MANAGER', 'ACCOUNTANT', 'BOARD']} title="بستن ماه"><Close key={buildingId} /></StaffGate>;
}

function Close() {
  const { buildingId, roles } = useSession();
  const canClose = roles.includes('ACCOUNTANT') || roles.includes('ADMIN');
  const canPublish = canClose || roles.includes('MANAGER');
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [months, setMonths] = useState<LatticeMonth[] | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [checks,showChecks]=useState<{payments:number;expenses:number;billed:number}|null>(null);
  const [checked,check]=useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!buildingId) return Promise.resolve();
    return api<BuildingSummary>(`/buildings/${buildingId}`)
      .then(async (s) => {
        setSummary(s);
        check(false);
        showChecks(await api<{payments:number;expenses:number;billed:number}>('/buildings/'+buildingId+'/charges/checklist'));
        const l = await api<{ months: LatticeMonth[] }>(`/buildings/${buildingId}/periods`);
        setMonths(l.months);
        if (s.openPeriod) setReport(await api<Report>(`/buildings/${buildingId}/periods/${s.openPeriod.year}/${s.openPeriod.month}/report`));
      })
      .catch((e: unknown) => setError((e as Error).message));
  }, [buildingId]);
  useEffect(() => { void load(); }, [load]);

  const close = async () => {
    if (!buildingId || !summary?.openPeriod) return;
    setBusy(true); setError(null);
    try {
      const r = await api<{ statementsIssued: number; hash: string }>(`/buildings/${buildingId}/periods/${summary.openPeriod.year}/${summary.openPeriod.month}/close`, { json: {} });
      setOk(`${periodLabel(summary.openPeriod.year, summary.openPeriod.month)} بسته شد. ${faDigits(r.statementsIssued)} صورت‌حساب صادر شد.`);
      setConfirm(false); await load();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };
  const publish = async () => {
    if (!buildingId || !summary?.latestClosed) return;
    setBusy(true); setError(null);
    try {
      await api(`/buildings/${buildingId}/periods/${summary.latestClosed.year}/${summary.latestClosed.month}/publish`, { json: {} });
      setOk(`نور ${periodLabel(summary.latestClosed.year, summary.latestClosed.month).split(' ')[0]} روشن شد.`); await load();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <TopBar title="بستن ماه" sub={summary?.name} back="/console" />
      <main className="screen financeDesk">
        {summary && <strong>{summary.name} · {roles.map(r => ROLE_FA[r]).join('، ')}</strong>}
        {error ? (!months || (summary?.openPeriod && !report)) ? <Retry message={error} retry={() => window.location.reload()} /> : <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {months ? <Card><span className="lbl cardh">شبکه‌ی سال</span><YearLattice months={months} year={months[0]?.year ?? 1405} /></Card> : error ? null : <Skeleton h={300} />}

        {summary?.openPeriod ? (
          <Card className="royal">
            <span className="lbl cardh">دوره‌ی باز</span>
            <b style={{ fontSize: '1.25rem' }}>{periodLabel(summary.openPeriod.year, summary.openPeriod.month)}</b>
            {report ? (
              <dl className="kv">
                {report.funds.map((f) => <div key={f.fund} style={{ display: 'contents' }}><dt>{FUND_FA[f.fund]} · ورودی / خروجی (تومان)</dt><dd className="num">{toman(f.inRial)} / {toman(f.outRial)}</dd></div>)}
              </dl>
            ) : error ? null : <Skeleton h={80} />}
            {checks&&<div className="card sunk">
              <b>کنترل پیش از بستن · کل ساختمان</b>
              <p>واحدهای دارای شارژ در دوره · {faDigits(checks.billed)}</p>
              <p>پرداخت منتظر تأیید · {faDigits(checks.payments)}</p>
              <p>هزینه در انتظار تأیید یا ثبت · {faDigits(checks.expenses)}</p>
              {canClose&&<label><input type="checkbox" checked={checked} onChange={e=>{check(e.target.checked);setConfirm(false)}}/> گردش بانک، موارد باز و تعداد واحدها را بررسی کردم.</label>}
            </div>}
            <span className="lbl">پیش از بستن: تطبیق بانکی کامل، همه‌ی هزینه‌ها تعیین تکلیف. پس از بستن هیچ سندی در این دوره ثبت نمی‌شود؛ اصلاح فقط با سند معکوس در دوره‌ی بعد.</span>
            {!canClose ? <div className="banner info">بستن ماه فقط برای حسابدار است.</div> : !confirm ? (
              <button className="btn" type="button" disabled={!checked||!report} onClick={() => setConfirm(true)}>بستن {periodLabel(summary.openPeriod.year, summary.openPeriod.month)}</button>
            ) : (
              <Card className="sunk">
                <b>بستن {periodLabel(summary.openPeriod.year, summary.openPeriod.month)} در {summary.name} برگشت‌ناپذیر است.</b>
                <span className="lbl">دفتر این دوره هش می‌شود، دوره قفل می‌شود و برای هر واحد یک صورت‌حساب تغییرناپذیر صادر می‌شود (مهلت پرداخت: همان روزی از ماه بعد که هنگام صدور شارژ تعیین شد، وگرنه روز پانزدهم).</span>
                <button className="btn sec" type="button" autoFocus onClick={() => setConfirm(false)}>انصراف</button>
                <button className="btn" type="button" disabled={busy||!checked} onClick={() => void close()}>{busy ? '…' : 'قفل کردن دوره'}</button>
              </Card>
            )}
          </Card>
        ) : summary ? <Card><Empty text="دوره‌ی بازی وجود ندارد." /></Card> : null}

        {summary?.latestClosed ? (
          <Card className="sunk">
            <Seal label="بسته شد" text={`بسته‌شده · ${periodLabel(summary.latestClosed.year, summary.latestClosed.month)}`} />
            <bdi className="ltr lbl">{summary.latestClosed.hash?.slice(0, 32)}…</bdi>
            {summary.latestClosed.publishedAt ? <span className="chip ok">منتشرشده · ساعت ارسی</span> : canPublish ? <button className="btn" type="button" disabled={busy} onClick={() => void publish()}>انتشار گزارش (ساعت ارسی)</button> : <span className="chip warn">در انتظار انتشار</span>}
          </Card>
        ) : null}
      </main>
    </>
  );
}
