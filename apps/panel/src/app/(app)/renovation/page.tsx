'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PermitRow } from '@/components/Renovation';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Permit, type PermitsMine } from '@/lib/api';
import { useSession } from '@/lib/session';

/** RN-01 «مجوز بازسازی»: the unit's permits; the office's queue; the desk's crews for today. */
export default function RenovationPage() {
  const router = useRouter();
  const { buildingId, roles, unit, atDesk, crewOnly } = useSession();
  const office = roles.some((r) => ['MANAGER', 'BOARD', 'ADMIN'].includes(r));
  const [mine, setMine] = useState<PermitsMine | null>(null);
  const [all, setAll] = useState<Permit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!buildingId) return;
    if (unit) api<PermitsMine>(`/buildings/${buildingId}/renovations/mine`).then(setMine).catch((e) => setError(e.message));
    if (office || atDesk) api<Permit[]>(`/buildings/${buildingId}/renovations`).then(setAll).catch((e) => setError(e.message));
  }, [buildingId, unit, office, atDesk]);
  const open = (p: Permit) => router.push(`/renovation/${p.id}`);

  const waiting = all?.filter((p) => p.phase === 'REQUESTED') ?? [];
  const now = all?.filter((p) => p.phase === 'ACTIVE' || p.phase === 'OVERDUE') ?? [];
  const soon = all?.filter((p) => p.phase === 'UPCOMING') ?? [];
  const past = all?.filter((p) => ['REJECTED', 'CANCELED', 'DONE'].includes(p.phase)) ?? [];

  return (
    <>
      <TopBar title="مجوز بازسازی" back={crewOnly ? '/lobby' : office ? '/console' : '/home'} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}

        {unit && mine ? (
          <Card>
            <span className="lbl cardh">واحد من</span>
            {mine.canAsk.length ? <Link className="btn" href="/renovation/new">درخواست مجوز بازسازی</Link> : <span className="lbl">درخواست بازسازی را مالک واحد یا وکیل او ثبت می‌کند.</span>}
            <div className="list">
              {mine.permits.length === 0 ? <Empty text="این واحد مجوزی ندارد." /> : mine.permits.map((p) => <PermitRow key={p.id} p={p} onClick={() => open(p)} showUnit={false} />)}
            </div>
            <span className="lbl">مدیر یا هیئت‌مدیره درخواست را با شرط‌هایش تأیید می‌کند. بعد از تأیید، لابی اکیپ را در ساعت‌های مجاز راه می‌دهد و اگر کار پرسروصداست به طبقهٔ بالا و پایین خبر داده می‌شود. جمعه‌ها کار نمی‌شود.</span>
          </Card>
        ) : unit ? <Skeleton h={90} /> : null}

        {office || atDesk ? (all === null ? <Skeleton h={64} n={3} /> : (
          <>
            {office ? (
              <Card>
                <span className="lbl cardh">در انتظار تصمیم</span>
                <div className="list">{waiting.length ? waiting.map((p) => <PermitRow key={p.id} p={p} onClick={() => open(p)} />) : <Empty text="درخواستی در انتظار نیست." />}</div>
              </Card>
            ) : null}
            <Card>
              <span className="lbl cardh">اکیپ‌های امروز</span>
              <div className="list">{now.length ? now.map((p) => <PermitRow key={p.id} p={p} onClick={() => open(p)} />) : <Empty text="امروز بازسازی‌ای در جریان نیست." />}</div>
            </Card>
            {soon.length ? (
              <Card>
                <span className="lbl cardh">به‌زودی</span>
                <div className="list">{soon.map((p) => <PermitRow key={p.id} p={p} onClick={() => open(p)} />)}</div>
              </Card>
            ) : null}
            {office && past.length ? (
              <Card className="sunk">
                <span className="lbl cardh">گذشته</span>
                <div className="list">{past.map((p) => <PermitRow key={p.id} p={p} onClick={() => open(p)} />)}</div>
              </Card>
            ) : null}
          </>
        )) : null}
      </main>
    </>
  );
}
