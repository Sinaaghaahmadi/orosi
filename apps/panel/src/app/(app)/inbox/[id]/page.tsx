'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Notification } from '@/lib/api';
import { jalaliDateTime } from '@/lib/format';
import { glyph, SECTION_FA } from '@/lib/inbox';
import { useSession } from '@/lib/session';

/** IN-02 One message in full, from the history; opening it reads it. A message with a screen links there. */
export default function NotePage() {
  const { id } = useParams<{ id: string }>();
  const { buildingId } = useSession();
  const [n, setN] = useState<(Notification & { wasUnread?: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!buildingId) return;
    api<Notification & { wasUnread?: boolean }>(`/buildings/${buildingId}/inbox/${id}`)
      .then((x) => { setN(x); if (x.wasUnread) window.dispatchEvent(new Event('orosi:inbox')); })
      .catch((e) => setError(e.message));
  }, [buildingId, id]);
  const k = n ? glyph(n.kind) : null;
  const link = n?.link && n.link.startsWith('/') && n.link !== '/inbox' ? n.link : null;
  return (
    <>
      <TopBar title="اعلان" sub={n?.section ? SECTION_FA[n.section] : undefined} back="/inbox" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {!n ? (error ? null : <Skeleton h={160} />) : (
          <Card className={n.urgent ? 'royal' : ''}>
            <div className="row note" style={{ borderBlockEnd: 0 }}>
              <span className={`req-k nt ${k!.c}`} aria-hidden="true">{k!.g}</span>
              <div className="grow"><span className="t">{n.title}</span><small className="when">{jalaliDateTime(n.createdAt)}{n.urgent ? <b className="urg"> · فوری</b> : null}</small></div>
            </div>
            {n.body ? <p className="notebody">{n.body}</p> : null}
            {link ? <Link className="btn" href={link}>رفتن به صفحهٔ مربوط</Link> : null}
            <Link className="btn sec" href="/inbox">همهٔ اعلان‌ها</Link>
          </Card>
        )}
      </main>
    </>
  );
}
