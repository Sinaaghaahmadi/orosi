'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { RequestRow } from '@/components/Requests';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, type RequestStats, type ServiceRequest } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { categoryFa, KIND_FA } from '@/lib/requests';
import type { RequestKind } from '@/lib/api';
import { useSession } from '@/lib/session';

type View = 'open' | 'late' | 'me' | 'done';

/** MR-01 Care desk: what is open, what is late, how fast and how well the building answers. */
export default function CareDeskPage() {
  return <StaffGate roles={['MANAGER', 'BOARD', 'STAFF', 'TECHNICIAN', 'LOBBY', 'ACCOUNTANT']} title="میز رسیدگی"><Desk /></StaffGate>;
}

function Desk() {
  const { buildingId, me, roles, worker, crewOnly, loading, isStaff, atDesk } = useSession();
  // the person on the job opens on their own jobs
  const [picked,setView]=useState<View>();
  const view=picked??(worker&&!roles.some(r=>r==='MANAGER'||r==='BOARD'||r==='ADMIN')?'me':'open');
  const [open, setOpen] = useState<ServiceRequest[] | null>(null);
  const [done, setDone] = useState<ServiceRequest[] | null>(null);
  const [stats, setStats] = useState<RequestStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const manager = roles.some((r) => r === 'MANAGER' || r === 'BOARD' || r === 'ADMIN');

  useEffect(() => {
    if (!buildingId) return;
    Promise.all([
      api<ServiceRequest[]>(`/buildings/${buildingId}/requests?state=open`),
      api<ServiceRequest[]>(`/buildings/${buildingId}/requests?state=done`),
      api<RequestStats>(`/buildings/${buildingId}/requests/stats`),
    ]).then(([o, d, s]) => { setOpen(o); setDone(d); setStats(s); }).catch((e) => setError(e.message));
  }, [buildingId]);

  const rank = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 } as const;
  const list = useMemo(() => {
    if (!open || !done) return null;
    const byUrgency = [...open].sort((a, b) => Number(b.overdue) - Number(a.overdue) || rank[a.priority] - rank[b.priority] || a.dueAt.localeCompare(b.dueAt));
    if (view === 'late') return byUrgency.filter((r) => r.overdue);
    if (view === 'me') return byUrgency.filter((r) => r.assignee?.id === me?.id);
    if (view === 'done') return done;
    return byUrgency;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, done, view, me]);

  const top = stats ? Object.entries(stats.byCategory).sort((a, b) => b[1] - a[1]).slice(0, 3) : [];

  return (
    <>
      <TopBar title={crewOnly ? "کارها" : "میز رسیدگی"} sub="خرابی، تعمیر، نظافت" back={loading ? undefined : isStaff ? "/console" : atDesk ? "/lobby" : undefined} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {!crewOnly && (stats ? (
          <div className="tiles">
            <div className="tile"><b>{faDigits(stats.open)}</b><span>باز</span></div>
            <div className={`tile ${stats.overdue ? 'crit' : ''}`}><b>{faDigits(stats.overdue)}</b><span>از مهلت گذشته</span></div>
            <div className="tile"><b>{stats.onTimePct === null ? '—' : `${faDigits(stats.onTimePct)}٪`}</b><span>به‌موقع (۹۰ روز)</span></div>
            <div className="tile"><b>{stats.medianHours === null ? '—' : stats.medianHours < 48 ? `${faDigits(stats.medianHours)} ساعت` : `${faDigits(Math.round(stats.medianHours / 24))} روز`}</b><span>زمان معمول انجام</span></div>
            <div className="tile"><b>{stats.rating === null ? '—' : `${faDigits(String(stats.rating).replace('.', '٫'))} از ۵`}</b><span>رضایت ساکنان{stats.ratingCount ? ` (${faDigits(stats.ratingCount)})` : ''}</span></div>
            <div className="tile"><b>{faDigits(stats.urgent)}</b><span>فوری باز</span></div>
          </div>
        ) : <Skeleton h={120} />)}
        {!crewOnly&&top.length ? <span className="lbl">بیشترین گزارش باز: {top.map(([k, n]) => { const [kind, cat] = k.split(':') as [RequestKind, string]; return `${categoryFa(kind, cat).fa} (${KIND_FA[kind]}) ${faDigits(n)}`; }).join('، ')}</span> : null}

        {crewOnly&&<strong>مسئولیت‌های من · ابتدا موارد دیرشده و فوری</strong>}
        <div className="grid2">
          <Link className="btn" href="/requests/new">ثبت درخواست</Link>
          <Link href="/support" className="btn sec">تیکت‌ها</Link>
          {manager ? <Link className="btn sec" href="/console/requests/plans">برنامهٔ دوره‌ای</Link> : null}
        </div>

        <div className="filters" role="group" aria-label="نمایش">
          {([['open', 'همهٔ باز'], ['late', 'دیرشده'], ['me', 'کارهای من'], ['done', 'انجام‌شده']] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>
          ))}
        </div>
        <Card>
          <div className="list">
            {list === null ? <Skeleton h={60} n={3} /> : list.length === 0 ? <Empty text={view === 'late' ? 'هیچ کاری از مهلتش نگذشته است.' : 'چیزی در این فهرست نیست.'} /> : list.map((r) => <RequestRow key={r.id} r={r} href={`/requests/${r.id}`} />)}
          </div>
        </Card>
      </main>
    </>
  );
}
