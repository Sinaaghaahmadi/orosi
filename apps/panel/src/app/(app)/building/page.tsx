'use client';
import { useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Eyebrow, Seal, Skeleton } from '@/components/ui';
import { YearLattice } from '@/components/YearLattice';
import { api, type BuildingSummary, type Contract, type LatticeMonth, type LedgerEntry, type Report } from '@/lib/api';
import { CATEGORY, KIND, STATUS } from '@/lib/contracts';
import { accountName, faDigits, FUND_FA, jalaliDate, KIND_FA, periodLabel, toman, tomanCompact } from '@/lib/format';
import { useSession } from '@/lib/session';

function FinanceReference({ value, number }: { value: string; number?: string }) {
  const report = number === undefined;
  return (
    <details dir="rtl" style={{ minWidth: 0, fontSize: '0.875rem', lineHeight: 1.9 }}>
      <summary style={{ cursor: 'pointer', minHeight: 44, paddingBlock: 9, color: report ? 'var(--gold2)' : 'var(--sepia)' }}>
        {report ? 'کد شناسایی گزارش ماهانه' : <>سند شمارهٔ <bdi>{number}</bdi> · کد شناسایی سند</>}
      </summary>
      <div style={{ paddingBlockEnd: 10 }}>
        {report
          ? 'این کد هنگام بستن ماه ثبت شده و برای تطبیق نسخه‌های این گزارش است.'
          : 'برای پیگیری با حسابدار، شمارهٔ سند را بگویید. کد زیر برای تطبیق محتوای سند است.'}
        <code dir="ltr" style={{ display: 'block', textAlign: 'left', overflowWrap: 'anywhere', whiteSpace: 'normal', userSelect: 'all', marginTop: 6, fontSize: '0.875rem' }}>{value}</code>
      </div>
    </details>
  );
}

/** OA-10 Building finance: segregated account, FundPanes, YearLattice, monthly report, owner-audience ledger. */
export default function BuildingPage() {
  const { buildingId, isStaff } = useSession();
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [months, setMonths] = useState<LatticeMonth[] | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [picked, setPicked] = useState<LatticeMonth | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cover, setCover] = useState<Contract[] | null>(null);

  useEffect(() => {
    if (buildingId) api<Contract[]>(`/buildings/${buildingId}/contracts`).then((l) => setCover(l.filter((c) => c.status !== 'RENEWED' && c.status !== 'ENDED'))).catch(() => setCover([]));
  }, [buildingId]);

  useEffect(() => {
    if (!buildingId) return;
    api<BuildingSummary>(`/buildings/${buildingId}`).then(setSummary).catch((e) => setError(e.message));
    api<{ year: number; months: LatticeMonth[] }>(`/buildings/${buildingId}/periods`).then((l) => {
      setMonths(l.months); setYear(l.year);
      const latest = l.months.find((m) => m.state === 'latest') ?? null;
      setPicked(latest);
    }).catch((e) => setError(e.message));
  }, [buildingId]);

  const pick = (m: LatticeMonth | null) => { setPicked(m); setReport(null); setLedger(null); };

  useEffect(() => {
    if (!buildingId || !picked) return;
    let alive = true;
    api<Report>(`/buildings/${buildingId}/periods/${picked.year}/${picked.month}/report`).then((r) => { if (alive) setReport(r); }).catch((e) => setError(e.message));
    api<LedgerEntry[]>(`/buildings/${buildingId}/ledger?periodId=${picked.periodId}&audience=owner`).then((l) => { if (alive) setLedger(l); }).catch(() => { if (alive) setLedger([]); });
    return () => { alive = false; };
  }, [buildingId, picked]);

  return (
    <>
      <TopBar title="مالی ساختمان" sub={summary?.name} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {summary ? (
          <>
            <Card className="sunk">
              <Eyebrow brand="حیاط">حساب جداگانه به نام ساختمان</Eyebrow>
              <b>{summary.bankName ?? 'بانک ساختمان'}</b>
              {summary.ibanMasked ? <bdi className="ltr lbl">{summary.ibanMasked}</bdi> : null}
            </Card>
            <div>
              <span className="lbl cardh" style={{ display: 'block', marginBottom: 6 }}>شیشه‌ها · صندوق‌های ساختمان</span>
              <div className="panes">
                {(['OPERATING', 'RESERVE', 'SPECIAL'] as const).map((f) => <div key={f}><b className="num">{tomanCompact(summary.funds[f])}</b><small>{FUND_FA[f]}</small></div>)}
              </div>
            </div>
          </>
        ) : <Skeleton h={120} />}

        {months && year ? (
          <Card>
            <span className="lbl cardh">شبکه‌ی سال {faDigits(year)} · شیشه‌ی روشن: آخرین گزارش منتشرشده</span>
            <YearLattice months={months} year={year} onPick={(m) => (m.state === 'closed' || m.state === 'latest' || (isStaff && m.state === 'open')) && pick(m)} />
          </Card>
        ) : <Skeleton h={320} />}

        {picked ? (
          <Card>
            {picked.state === 'latest' ? <div className="brand-moment"><b>نور {periodLabel(picked.year, picked.month).split(' ')[0]} روشن شد.</b><span className="lbl">گزارش {periodLabel(picked.year, picked.month)} منتشر شد{picked.closedAt ? ` · بسته‌شده توسط حسابدار در ${jalaliDate(picked.closedAt)}` : ''}</span></div> : <span className="lbl">گزارش {periodLabel(picked.year, picked.month)}{picked.state === 'open' ? ' (در جریان؛ هنوز بسته نشده)' : ''}</span>}
            {report ? (
              <div className="list">
                {report.funds.map((f) => (
                  <div key={f.fund} className="kv" style={{ padding: '10px 0', borderBottom: '1px solid var(--divider)' }}>
                    <dt style={{ gridColumn: '1 / -1', color: 'var(--gold2)', fontWeight: 600 }}>{FUND_FA[f.fund]}</dt>
                    <dt>مانده‌ی ابتدای دوره</dt><dd className="num">{toman(f.openingRial)}</dd>
                    <dt>ورودی</dt><dd className="num">{toman(f.inRial)}</dd>
                    <dt>خروجی</dt><dd className="num">{toman(f.outRial)}</dd>
                    <dt style={{ fontWeight: 600, color: 'var(--text)' }}>مانده‌ی پایان دوره</dt><dd className="num" style={{ fontWeight: 600 }}>{toman(f.closingRial)} تومان</dd>
                  </div>
                ))}
              </div>
            ) : <Skeleton h={160} />}
            {picked.hash ? <Seal label="بسته شد" text={`بسته‌شده · ${periodLabel(picked.year, picked.month)}`} /> : null}
            {picked.hash ? <FinanceReference key={picked.hash} value={picked.hash} /> : null}
          </Card>
        ) : months ? <Card><Empty text="هنوز ماهی بسته نشده است. اولین گزارش پس از بستن ماه منتشر می‌شود." /></Card> : null}

        {picked && ledger ? (
          <Card>
            <span className="lbl cardh">دفتر {periodLabel(picked.year, picked.month)} · {isStaff ? 'نمای مالک' : 'آنچه هر مالک می‌بیند'}</span>
            {ledger.length === 0 ? <Empty text="سندی در این دوره نیست." /> : (
              <div className="ledger">
                {ledger.slice(0, 30).map((e) => (
                  <div key={e.id} className="e">
                    <div className="h"><b>{faDigits(e.memo)}</b><span className="chip neutral">{KIND_FA[e.kind] ?? e.kind}</span></div>
                    {e.lines.map((l, i) => <div key={i} className="l"><span>{FUND_FA[l.fund]} · {accountName(l.account)}{l.unitId ? ' · واحد من' : ''}</span><span>{l.debitRial !== '0' ? toman(l.debitRial) : ''}</span><span>{l.creditRial !== '0' ? toman(l.creditRial) : ''}</span></div>)}
                    <FinanceReference number={faDigits(String(e.seq))} value={e.hash} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        ) : null}

        {cover && cover.length ? (
          <Card>
            <span className="lbl cardh">پوشش ساختمان: نگهداری، بیمه و پروانه</span>
            <div className="list">
              {cover.map((c) => (
                <div key={c.id} className="row">
                  <div className="grow"><span className="t">{c.title}</span><small>{KIND[c.kind]} · {CATEGORY[c.category] ?? c.category}{c.vendor ? ` · ${c.vendor}` : ''} · تا {jalaliDate(c.endsOn, { day: 'numeric', month: 'long', year: 'numeric' })}</small></div>
                  <span className={`chip ${STATUS[c.status].tone}`}>{STATUS[c.status].label}</span>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </main>
    </>
  );
}
