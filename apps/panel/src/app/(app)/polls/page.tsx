'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PollRow } from '@/components/Polls';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Eyebrow, Skeleton } from '@/components/ui';
import { api, type Poll } from '@/lib/api';
import { useSession } from '@/lib/session';

/** PL-01 Polls: what the building is deciding, open ones first. */
export default function PollsPage() {
  const { buildingId, roles } = useSession();
  const [list, setList] = useState<Poll[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const manager = roles.some((r) => r === 'MANAGER' || r === 'BOARD' || r === 'ADMIN');
  useEffect(() => { if (buildingId) api<Poll[]>(`/buildings/${buildingId}/polls`).then(setList).catch((e) => setError(e.message)); }, [buildingId]);
  const open = list?.filter((p) => p.open) ?? [];
  const closed = list?.filter((p) => !p.open) ?? [];
  return (
    <>
      <TopBar title="رأی‌گیری" sub="تصمیم‌های ساختمان" back="/home" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        <Card className="royal">
          <Eyebrow brand="رأی">هر واحد، یک رأی ماندگار</Eyebrow>
          <p className="lbl" style={{ margin: 0 }}>رأی هر واحد یک بار ثبت می‌شود و دیگر عوض یا پاک نمی‌شود. مدیر فقط می‌بیند چه کسی رأی داده، نه چه رأیی.</p>
          {manager ? <Link className="btn" href="/console/polls">رأی‌گیری تازه</Link> : null}
        </Card>
        <Card>
          <p className="lbl cardh">باز</p>
          <div className="list">{list === null ? <Skeleton h={60} n={2} /> : open.length === 0 ? <p className="lbl" style={{ margin: 0 }}>الان رأی‌گیری بازی نیست.</p> : open.map((p) => <PollRow key={p.id} p={p} />)}</div>
        </Card>
        {closed.length ? (
          <Card className="sunk">
            <p className="lbl cardh">پایان‌یافته</p>
            <div className="list">{closed.map((p) => <PollRow key={p.id} p={p} />)}</div>
          </Card>
        ) : list && !open.length ? <Empty text="هنوز رأی‌گیری‌ای نبوده است." /> : null}
      </main>
    </>
  );
}
