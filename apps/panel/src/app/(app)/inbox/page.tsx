'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { VisitAsk } from '@/components/Lobby';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Inbox, type InboxSection, type LobbyMine, type Notification } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { glyph, SECTION_FA, targetOf } from '@/lib/inbox';
import { ago } from '@/lib/lobby';
import { useSession } from '@/lib/session';

type Filter = 'all' | 'unread' | 'urgent' | InboxSection;
const SECTIONS: InboxSection[] = ['money', 'service', 'lobby', 'building'];
const tehranDay = (iso: string) => new Date(new Date(iso).getTime() + 210 * 60_000).toISOString().slice(0, 10);

/**
 * IN-01 The inbox and its full history: newest first, filtered by section, unread or urgent, a page at a time.
 * A message stays new until it is opened; opening it goes straight to its screen.
 */
export default function InboxPage() {
  const router = useRouter();
  const { buildingId, unit, crewOnly, signOut } = useSession();
  const [data, setData] = useState<Inbox | null>(null);
  const [more, setMore] = useState(false);
  const [asks, setAsks] = useState<LobbyMine['visits']>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);

  const query = useCallback((f: Filter, before?: string) => {
    const q = new URLSearchParams({ take: '30' });
    if (f === 'unread') q.set('unread', 'true'); else if (f === 'urgent') q.set('urgent', 'true'); else if (f !== 'all') q.set('section', f);
    if (before) q.set('before', before);
    return api<Inbox>(`/buildings/${buildingId}/inbox?${q}`);
  }, [buildingId]);

  const load = useCallback(() => {
    if (!buildingId) return;
    query(filter).then(setData).catch((e) => setError(e.message));
  }, [buildingId, filter, query]);
  useEffect(() => { load(); }, [load]);

  const loadAsks = useCallback(() => {
    if (buildingId && unit) api<LobbyMine>(`/buildings/${buildingId}/lobby/mine`).then((m) => setAsks(m.visits.filter((v) => v.status === 'ASKING'))).catch(() => {});
  }, [buildingId, unit]);
  useEffect(() => { loadAsks(); const t = setInterval(loadAsks, 10_000); return () => clearInterval(t); }, [loadAsks]);

  const next = async () => {
    if (!data?.next) return;
    setMore(true);
    try { const page = await query(filter, data.next); setData({ ...page, items: [...data.items, ...page.items] }); } catch (e) { setError((e as Error).message); } finally { setMore(false); }
  };
  const open = (n: Notification) => {
    if (!n.readAt && buildingId) {
      // read it now, so the bell and the list agree even before the next screen loads
      setData((d) => d && { ...d, unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) });
      void api(`/buildings/${buildingId}/inbox/read`, { json: { ids: [n.id] } }).then(() => window.dispatchEvent(new Event('orosi:inbox'))).catch(() => {});
    }
    router.push(targetOf(n));
  };
  const readAll = async () => {
    if (!buildingId) return;
    await api(`/buildings/${buildingId}/inbox/read`, { json: {} });
    window.dispatchEvent(new Event('orosi:inbox'));
    load();
  };

  const today = tehranDay(new Date().toISOString());
  const items = data?.items ?? null;
  const groups = items ? [{ h: 'امروز', list: items.filter((i) => tehranDay(i.createdAt) === today) }, { h: 'پیش‌تر', list: items.filter((i) => tehranDay(i.createdAt) !== today) }].filter((g) => g.list.length) : [];
  const chip = (f: Filter, label: string, n?: number) => (
    <button key={f} type="button" aria-pressed={filter === f} onClick={() => { if (f !== filter) { setData(null); setFilter(f); } }}>{label}{n ? <b className="cnt">{faDigits(n)}</b> : null}</button>
  );

  return (
    <>
      <TopBar title="اعلان‌ها" sub={data ? (data.unread ? `${faDigits(data.unread)} خوانده‌نشده` : 'همه خوانده شده') : undefined} back={crewOnly ? undefined : '/home'} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {asks.map((v) => <VisitAsk key={v.id} v={v} onDone={loadAsks} />)}

        <div className="filters scroll" role="group" aria-label="نمایش">
          {chip('all', 'همه')}
          {chip('unread', 'خوانده‌نشده', data?.unread)}
          {chip('urgent', 'فوری‌ها')}
          {SECTIONS.map((s) => chip(s, SECTION_FA[s], data?.sections?.[s].unread))}
        </div>

        {items === null ? <Skeleton h={64} n={4} /> : items.length === 0 ? (
          <Card><Empty text={filter === 'all' ? 'اعلانی نیست. هر خبری از لابی، رسیدگی، حساب‌ها و مدیریت اینجا می‌آید و می‌ماند.' : 'در این بخش اعلانی نیست.'} /></Card>
        ) : groups.map((g) => (
          <Card key={g.h}>
            <p className="lbl cardh">{g.h}</p>
            <div className="list">
              {g.list.map((n) => {
                const k = glyph(n.kind);
                const fresh = !n.readAt;
                return (
                  <button key={n.id} type="button" className={`row note ${fresh ? 'new' : ''} ${n.urgent ? 'urgent' : ''}`} onClick={() => open(n)}>
                    <span className={`req-k nt ${k.c}`} aria-hidden="true">{k.g}</span>
                    <div className="grow">
                      <span className="t">{n.title}</span>
                      {n.body ? <small>{n.body}</small> : null}
                      <small className="when">{ago(n.createdAt)}{n.section ? ` · ${SECTION_FA[n.section]}` : ''}{n.urgent ? <b className="urg"> · فوری</b> : null}</small>
                    </div>
                    {fresh ? <i className="dot" aria-label="تازه" /> : <span className="go" aria-hidden="true">‹</span>}
                  </button>
                );
              })}
            </div>
          </Card>
        ))}

        {data?.next ? <button type="button" className="btn sec" disabled={more} onClick={() => void next()}>{more ? '…' : 'اعلان‌های قدیمی‌تر'}</button> : null}
        {data?.unread ? <button type="button" className="btn sec" onClick={() => void readAll()}>همه را خوانده‌شده کن</button> : null}
        {crewOnly ? <button type="button" className="btn sec" onClick={() => void signOut()}>خروج از حساب</button> : null}
      </main>
    </>
  );
}
