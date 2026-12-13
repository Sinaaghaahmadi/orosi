'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { VisitAsk } from '@/components/Lobby';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Inbox, type LobbyMine, type Notification } from '@/lib/api';
import { ago } from '@/lib/lobby';
import { useSession } from '@/lib/session';

const KIND_GLYPH: Record<string, { g: string; c: string }> = {
  package: { g: 'بس', c: 'pkg' },
  visit: { g: 'مه', c: 'vis' },
  'visit-ask': { g: 'مه', c: 'vis' },
  'visit-answer': { g: 'مه', c: 'vis' },
  notice: { g: 'اط', c: 'ntc' },
  job: { g: 'کا', c: '' },
  request: { g: 'رس', c: '' },
  incident: { g: 'رو', c: 'inc' },
  booking: { g: 'تا', c: 'bk' },
  poll: { g: 'رأ', c: 'poll' },
  payment: { g: 'وا', c: 'pay' },
  debt: { g: 'شا', c: 'debt' },
  clearance: { g: 'گو', c: 'pay' },
  contract: { g: 'قر', c: 'debt' },
  parking: { g: 'پا', c: 'inc' },
  renovation: { g: 'با', c: 'debt' },
  key: { g: 'کل', c: 'vis' },
  member: { g: 'عض', c: 'pay' },
};

/** IN-01 The inbox: everything اُرُسی told this person, newest first; a visitor at the door can be answered right here. */
export default function InboxPage() {
  const { buildingId, unit, crewOnly, signOut } = useSession();
  const [data, setData] = useState<Inbox | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [asks, setAsks] = useState<LobbyMine['visits']>([]);
  const [today, setToday] = useState('');
  const [filter, setFilter] = useState<'all' | 'urgent'>('all');
  const [error, setError] = useState<string | null>(null);

  const loadAsks = useCallback(() => {
    if (buildingId && unit) api<LobbyMine>(`/buildings/${buildingId}/lobby/mine`).then((m) => setAsks(m.visits.filter((v) => v.status === 'ASKING'))).catch(() => {});
  }, [buildingId, unit]);

  useEffect(() => {
    if (!buildingId) return;
    api<Inbox>(`/buildings/${buildingId}/inbox`)
      .then((d) => {
        setData(d);
        setToday(new Date(Date.now() + 210 * 60_000).toISOString().slice(0, 10));
        // Opening the inbox reads it; what was new stays marked for this visit.
        setFresh(new Set(d.items.filter((i) => !i.readAt).map((i) => i.id)));
        if (d.unread) return api(`/buildings/${buildingId}/inbox/read`, { json: {} }).then(() => window.dispatchEvent(new Event('orosi:inbox')));
      })
      .catch((e) => setError(e.message));
    loadAsks();
    const t = setInterval(loadAsks, 10_000);
    return () => clearInterval(t);
  }, [buildingId, loadAsks]);

  const items = data?.items.filter((i) => filter === 'all' || i.urgent) ?? null;
  const isToday = (n: Notification) => new Date(new Date(n.createdAt).getTime() + 210 * 60_000).toISOString().slice(0, 10) === today;
  const groups = items ? [{ h: 'امروز', list: items.filter(isToday) }, { h: 'پیش‌تر', list: items.filter((i) => !isToday(i)) }].filter((g) => g.list.length) : [];

  return (
    <>
      <TopBar title="اعلان‌ها" sub={data?.unread ? 'تازه‌ها با نشان طلایی' : 'همه خوانده شده'} back={crewOnly ? undefined : '/home'} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {asks.map((v) => <VisitAsk key={v.id} v={v} onDone={loadAsks} />)}

        <div className="filters" role="group" aria-label="نمایش">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>همه</button>
          <button type="button" aria-pressed={filter === 'urgent'} onClick={() => setFilter('urgent')}>فوری‌ها</button>
        </div>

        {items === null ? <Skeleton h={64} n={4} /> : items.length === 0 ? <Card><Empty text="اعلانی نیست. هر خبری از لابی، رسیدگی و مدیریت اینجا می‌آید." /></Card> : groups.map((g) => (
          <Card key={g.h}>
            <p className="lbl cardh">{g.h}</p>
            <div className="list">
              {g.list.map((n) => {
                const k = KIND_GLYPH[n.kind] ?? { g: 'ار', c: '' };
                const inner = (
                  <>
                    <span className={`req-k nt ${k.c}`} aria-hidden="true">{k.g}</span>
                    <div className="grow">
                      <span className="t">{n.title}</span>
                      {n.body ? <small>{n.body}</small> : null}
                      <small className="when">{ago(n.createdAt)}{n.urgent ? <b className="urg"> · فوری</b> : null}</small>
                    </div>
                    {fresh.has(n.id) ? <i className="dot" aria-label="تازه" /> : null}
                  </>
                );
                return n.link ? <Link key={n.id} href={n.link.split('#')[0]} className={`row note ${fresh.has(n.id) ? 'new' : ''}`}>{inner}</Link> : <div key={n.id} className={`row note ${fresh.has(n.id) ? 'new' : ''}`}>{inner}</div>;
              })}
            </div>
          </Card>
        ))}

        {crewOnly ? <button type="button" className="btn sec" onClick={() => void signOut()}>خروج از حساب</button> : null}
      </main>
    </>
  );
}
