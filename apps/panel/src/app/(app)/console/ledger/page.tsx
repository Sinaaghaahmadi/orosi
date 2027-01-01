'use client';
import { useLoad } from '@/components/ServiceHub';
import { Retry } from '@/components/Retry';
import { useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, ApiError, type BuildingSummary, type StaffLedgerEntry } from '@/lib/api';
import { accountName, faDigits, FUND_FA, jalaliDateTime, KIND_FA, periodLabel, toman } from '@/lib/format';
import { useSession } from '@/lib/session';

/**
 * AP-07 Staff ledger with reversals. A posted entry is never edited: the accountant corrects it with its mirror
 * image (a reversal) in the open month, with a recorded reason of at least 10 characters.
 */
export default function LedgerPage() {
  return <StaffGate roles={['ACCOUNTANT']} title="دفتر و سند معکوس"><Ledger /></StaffGate>;
}

function Ledger() {
  const { buildingId } = useSession();
  const { data: summary, error: summaryError, refresh: refreshSummary } = useLoad<BuildingSummary>(buildingId ? `/buildings/${buildingId}` : '');
  const { data: rows, error: ledgerError, refresh } = useLoad<StaffLedgerEntry[]>(buildingId ? `/buildings/${buildingId}/ledger` : '');
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const reverse = async (e: StaffLedgerEntry) => {
    if (!buildingId || !summary?.openPeriod) return;
    setBusy(true); setError(null); setOk(null);
    try {
      const r = await api<{ seq: number }>(`/buildings/${buildingId}/entries/${e.id}/reverse`, { json: { periodId: summary.openPeriod.id, reason: reason.trim() } });
      setOk(`سند #${faDigits(e.seq)} با سند معکوس #${faDigits(r.seq)} در ${periodLabel(summary.openPeriod.year, summary.openPeriod.month)} اصلاح شد.`);
      setTarget(null); setReason(''); refreshSummary(); refresh();
    } catch (er) { setError(er instanceof ApiError ? er.message : 'خطا'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <TopBar title="دفتر و سند معکوس" sub={summary?.openPeriod ? `دوره‌ی باز: ${periodLabel(summary.openPeriod.year, summary.openPeriod.month)}` : undefined} back="/console" />
      <main className="screen financeDesk">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {summaryError && <Retry message={summaryError} retry={refreshSummary} />}
        {summary && !summary.openPeriod ? <div className="banner info">دوره‌ی بازی نیست؛ سند معکوس فقط در دوره‌ی باز ثبت می‌شود.</div> : null}
        <Card>
          <span className="lbl cardh">آخرین سندهای دفتر</span>
          {ledgerError ? <Retry message={ledgerError} retry={refresh} /> : !rows ? <Skeleton h={80} n={4} /> : rows.length === 0 ? <Empty text="هنوز سندی ثبت نشده است." /> : (
            <div className="ledger">
              {rows.map((e) => {
                const reversible = e.kind !== 'REVERSAL' && !e.reversedById && !!summary?.openPeriod;
                return (
                  <div key={e.id} className="e">
                    <div className="h"><b>{faDigits(e.memo)}</b><span className="chip neutral">{KIND_FA[e.kind] ?? e.kind}</span></div>
                    {e.lines.map((l, i) => <div key={i} className="l"><span>{FUND_FA[l.fund]} · {accountName(l.account)}</span><span>{l.debitRial !== '0' ? toman(l.debitRial) : ''}</span><span>{l.creditRial !== '0' ? toman(l.creditRial) : ''}</span></div>)}
                    <span className="hash">#{faDigits(e.seq)} · {jalaliDateTime(e.createdAt)} · {e.hash.slice(0, 12)}</span>
                    {e.reversedById ? <span className="chip warn">معکوس شده</span> : null}
                    {reversible ? (target === e.id ? (
                      <div className="form" style={{ marginTop: 8 }}>
                        <div className="field"><label htmlFor={`rr-${e.id}`}>دلیل سند معکوس (دست‌کم ۱۰ کاراکتر)</label><input id={`rr-${e.id}`} value={reason} onChange={(ev) => setReason(ev.target.value)} /></div>
                        <span className="lbl">این کار برگشت‌ناپذیر است: قرینه‌ی همین سند در دوره‌ی باز ثبت می‌شود.</span>
                        <div className="grid2"><button className="btn sec" type="button" onClick={() => { setTarget(null); setReason(''); }}>انصراف</button><button className="btn crit" type="button" disabled={busy || reason.trim().length < 10} onClick={() => void reverse(e)}>ثبت سند معکوس</button></div>
                      </div>
                    ) : <button type="button" className="btn sec" style={{ minHeight: 40, marginTop: 8 }} onClick={() => { setTarget(e.id); setReason(''); }}>سند معکوس…</button>) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </main>
    </>
  );
}
