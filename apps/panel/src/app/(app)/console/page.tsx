'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Mark, WaxSeal } from '@/components/Emblem';
import { TopBar } from '@/components/Shell';
import { Amount, Card, Empty, ErrorNote, Pips, Row, Skeleton, StatusChip } from '@/components/ui';
import { api, type BuildingSummary, type Expense } from '@/lib/api';
import { faDigits, periodLabel, ROLE_FA } from '@/lib/format';
import { useSession } from '@/lib/session';

/** MP-01 / BD-04 / AP-01 in one mobile console: approvals inbox, collection, close status, units. */
export default function ConsolePage() {
  const router = useRouter();
  const { buildingId, roles, isStaff, loading, me, signOut } = useSession();
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [pending, setPending] = useState<Expense[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!buildingId || !isStaff) return;
    api<BuildingSummary>(`/buildings/${buildingId}`).then(setSummary).catch((e) => setError(e.message));
    api<Expense[]>(`/buildings/${buildingId}/expenses?status=PENDING`).then(setPending).catch((e) => setError(e.message));
  }, [buildingId, isStaff]);

  if (loading) return <main className="screen"><Skeleton h={56} /><Skeleton h={120} n={2} /></main>;
  if (!isStaff) return <><TopBar title="مدیریت" /><main className="screen"><Empty text="این بخش برای مدیر، حسابدار و هیئت‌مدیره است." /></main></>;

  const canClose = roles.includes('ACCOUNTANT') || roles.includes('ADMIN');
  const canApprove = roles.includes('BOARD') || roles.includes('MANAGER') || roles.includes('ADMIN');

  return (
    <>
      <TopBar title="مدیریت" sub={`${me?.displayName ?? ''} · ${roles.map((r) => ROLE_FA[r]).join('، ')}`} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}

        {summary ? (
          <div className="panes">
            <div><b className="num">{summary.collectionPct !== null ? `${faDigits(summary.collectionPct)}٪` : '—'}</b><small>وصول {summary.latestClosed ? periodLabel(summary.latestClosed.year, summary.latestClosed.month).split(' ')[0] : ''}</small></div>
            <div><b className="num">{pending ? faDigits(pending.length) : '…'}</b><small>در انتظار تأیید</small></div>
            <div><b>{summary.openPeriod ? periodLabel(summary.openPeriod.year, summary.openPeriod.month).split(' ')[0] : '—'}</b><small>دوره‌ی باز</small></div>
          </div>
        ) : <Skeleton h={80} />}

        <Card>
          <span className="lbl cardh">صندوق تأیید · هیچ گره‌ای تنها نیست</span>
          <div className="list">
            {pending === null ? <Skeleton h={56} n={2} /> : pending.length === 0 ? <Empty text="هزینه‌ای در انتظار تأیید نیست." /> : pending.map((e) => (
              <Row key={e.id} onClick={() => router.push(`/console/expenses/${e.id}`)} title={e.title} sub={`${faDigits(e.evidence.length)} سند · سطح ${e.band}${e.vendor ? ' · ' + e.vendor : ''}`} trailing={<><Amount rial={e.amountRial} size="table" /><Pips required={e.policy.required} received={e.policy.received} /></>} />
            ))}
          </div>
          {!canApprove ? <span className="lbl">نقش شما تأییدکننده نیست؛ فهرست فقط برای اطلاع است.</span> : null}
        </Card>

        <Card>
          <span className="lbl cardh">عملیات</span>
          <div className="list">
            <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/units')} title="واحدها و افراد" sub={summary ? `${faDigits(summary.unitCount)} واحد` : undefined} trailing={<span className="chip neutral">مدیر</span>} />
            <Row lead={<span className="lead bare" aria-hidden="true"><WaxSeal /></span>} onClick={() => router.push('/console/close')} title="بستن ماه" sub={summary?.openPeriod ? `دوره‌ی باز: ${periodLabel(summary.openPeriod.year, summary.openPeriod.month)}` : undefined} trailing={<span className={`chip ${canClose ? 'info' : 'neutral'}`}>{canClose ? 'حسابدار' : 'فقط حسابدار'}</span>} />
            <Row lead={<span className="lead bare" aria-hidden="true"><WaxSeal color="lapis" /></span>} onClick={() => router.push('/building')} title="مالی ساختمان و دفتر" sub="نمای مالکان" />
          </div>
        </Card>

        {summary?.latestClosed ? (
          <Card className="sunk">
            <span className="lbl cardh">آخرین بستن ماه</span>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b>{periodLabel(summary.latestClosed.year, summary.latestClosed.month)}</b><StatusChip status={summary.latestClosed.publishedAt ? 'POSTED' : 'CLOSED'} /></div>
            {summary.latestClosed.hash ? <bdi className="ltr lbl">{summary.latestClosed.hash.slice(0, 24)}…</bdi> : null}
          </Card>
        ) : null}

        <button type="button" className="btn sec" onClick={() => void signOut()}>خروج از حساب</button>
        <Link href="/home" className="lbl" style={{ textAlign: 'center' }}>بازگشت به خانه</Link>
      </main>
    </>
  );
}
