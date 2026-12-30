'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RequestRow } from '@/components/Requests';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Eyebrow, Skeleton } from '@/components/ui';
import { api, type ServiceRequest } from '@/lib/api';
import { useSession } from '@/lib/session';

/** RS-01 Requests: my reports and the building's common-area ones, open first. */
export default function RequestsPage() {
  const { buildingId, worker } = useSession();
  const [state, setState] = useState<'open' | 'done'>('open');
  const [mine, setMine] = useState(false);
  const [loaded, setLoaded] = useState<{ key: string; list: ServiceRequest[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!buildingId) return;
    const key = `${state}${mine ? '&mine=1' : ''}`;
    api<ServiceRequest[]>(`/buildings/${buildingId}/requests?state=${key}`).then((list) => setLoaded({ key, list })).catch((e) => setError(e.message));
  }, [buildingId, state, mine]);
  const list = loaded?.key === `${state}${mine ? '&mine=1' : ''}` ? loaded.list : null;

  return (
    <>
      <TopBar title="رسیدگی" sub="خرابی، تعمیر، نظافت" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        <Card className="royal">
          <Eyebrow brand="رسیدگی">چیزی خراب است یا نیاز به نظافت دارد؟</Eyebrow>
          <p className="lbl" style={{ margin: 0 }}>با یک عکس بگویید. شمارهٔ پیگیری می‌گیرید و هر قدم را همین‌جا می‌بینید؛ کار وقتی بسته می‌شود که شما تأیید کنید.</p>
          <Link className="btn" href="/requests/new">ثبت درخواست تازه</Link>
        </Card>

        {worker ? <Link className="btn sec" href="/console/requests">کارهای من و میز رسیدگی</Link> : null}

        <div className="filters" role="group" aria-label="نمایش">
          <button type="button" aria-pressed={state === 'open'} onClick={() => setState('open')}>باز</button>
          <button type="button" aria-pressed={state === 'done'} onClick={() => setState('done')}>انجام‌شده</button>
          <button type="button" aria-pressed={mine} onClick={() => setMine((m) => !m)}>درخواست‌های ثبت‌شده توسط من</button>
        </div>

        <Card>
          <div className="list">
            {list === null ? <Skeleton h={60} n={3} /> : list.length === 0 ? <Empty text={state === 'open' ? 'درخواست بازی نیست. همه‌چیز رو به راه است.' : 'هنوز کاری انجام نشده است.'} /> : list.map((r) => <RequestRow key={r.id} r={r} href={`/requests/${r.id}`} />)}
          </div>
        </Card>
      </main>
    </>
  );
}
