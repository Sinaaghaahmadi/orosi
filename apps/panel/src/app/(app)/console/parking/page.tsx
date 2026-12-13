'use client';
import { useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, ApiError, type SpotRow, type UnitRow } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { useSession } from '@/lib/session';

/** PK-02 The manager's spaces: add them in a run, give each to a unit, or mark it for guests. */
export default function ConsoleParkingPage() {
  return <StaffGate roles={['MANAGER']} title="جاهای پارک"><Spots /></StaffGate>;
}

function Spots() {
  const { buildingId } = useSession();
  const [spots, setSpots] = useState<SpotRow[] | null>(null);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [tick, setTick] = useState(0);
  const [prefix, setPrefix] = useState('P-');
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(10);
  const [kind, setKind] = useState<'UNIT' | 'GUEST'>('UNIT');
  const [level, setLevel] = useState('-1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    if (!buildingId) return;
    api<SpotRow[]>(`/buildings/${buildingId}/parking/spots`).then(setSpots).catch((e) => setError(e.message));
    api<UnitRow[]>(`/buildings/${buildingId}/units`).then(setUnits).catch(() => {});
  }, [buildingId, tick]);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setError(null); setOk(null);
    try { setOk(await fn()); setTick((t) => t + 1); } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); } finally { setBusy(false); }
  };
  const count = Math.max(0, to - from + 1);
  const add = () => run(async () => {
    const codes = Array.from({ length: count }, (_, i) => `${prefix.trim()}${from + i}`);
    const r = await api<{ added: number; skipped: number }>(`/buildings/${buildingId}/parking/spots`, { json: { codes, kind, ...(level.trim() ? { level: level.trim() } : {}) } });
    return `${faDigits(r.added)} جا اضافه شد${r.skipped ? `؛ ${faDigits(r.skipped)} شماره از قبل بود` : ''}.`;
  });
  const patch = (s: SpotRow, body: Record<string, unknown>, done: string) => run(async () => { await api(`/buildings/${buildingId}/parking/spots/${s.id}`, { method: 'PATCH', json: body }); return done; });

  const guest = spots?.filter((s) => s.kind === 'GUEST') ?? [];
  const own = spots?.filter((s) => s.kind === 'UNIT') ?? [];
  return (
    <>
      <TopBar title="جاهای پارک" back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        <Card className="form">
          <span className="lbl cardh">افزودن جا</span>
          <div className="filters" role="group" aria-label="نوع"><button type="button" aria-pressed={kind === 'UNIT'} onClick={() => setKind('UNIT')}>جای واحدها</button><button type="button" aria-pressed={kind === 'GUEST'} onClick={() => { setKind('GUEST'); if (prefix === 'P-') setPrefix('G-'); }}>جای مهمان</button></div>
          <div className="grid2">
            <div className="field ltr"><label htmlFor="px">پیشوند</label><input id="px" value={prefix} onChange={(e) => setPrefix(e.target.value)} maxLength={6} dir="ltr" /></div>
            <div className="field ltr"><label htmlFor="lv">طبقه</label><input id="lv" value={level} onChange={(e) => setLevel(e.target.value)} maxLength={10} dir="ltr" /></div>
            <div className="field num"><label htmlFor="fr">از شمارهٔ</label><input id="fr" type="number" min={1} value={from} onChange={(e) => setFrom(Math.max(1, Number(e.target.value) || 1))} /></div>
            <div className="field num"><label htmlFor="tt">تا شمارهٔ</label><input id="tt" type="number" min={from} value={to} onChange={(e) => setTo(Math.max(from, Number(e.target.value) || from))} /></div>
          </div>
          <button className="btn" type="button" disabled={busy || count < 1 || count > 300} onClick={() => void add()}>افزودن {faDigits(count)} جا: {prefix}{faDigits(from)} تا {prefix}{faDigits(to)}</button>
        </Card>

        <Card>
          <span className="lbl cardh">جای مهمان ({faDigits(guest.length)})</span>
          {spots === null ? <Skeleton h={48} n={2} /> : guest.length === 0 ? <Empty text="هنوز جای مهمانی نیست؛ ساکنان بدون آن نمی‌توانند برای مهمان جا بگیرند." /> : (
            <div className="chips">{guest.map((s) => <button key={s.id} type="button" className={`chip ${s.active ? (s.now ? 'warn' : 'ok') : 'neutral'}`} onClick={() => void patch(s, { kind: 'UNIT' }, `${s.code} جای واحد شد.`)} title="تبدیل به جای واحد">{s.code}{s.now ? ` · واحد ${faDigits(s.now.unit ?? '')}` : ''}</button>)}</div>
          )}
          {guest.length ? <span className="lbl">با زدن هر جا، آن را به جای واحدها برمی‌گردانید.</span> : null}
        </Card>

        <Card>
          <span className="lbl cardh">جای واحدها ({faDigits(own.length)})</span>
          <div className="list">
            {spots === null ? <Skeleton h={48} n={3} /> : own.length === 0 ? <Empty text="هنوز جایی ثبت نشده است." /> : own.map((s) => (
              <div key={s.id} className="row">
                <div className="grow"><span className="t" dir="ltr">{s.code}</span><small>{s.level ? `طبقهٔ ${faDigits(s.level)}` : ''}</small></div>
                <select aria-label={`واحد جای ${s.code}`} value={s.unit?.id ?? ''} disabled={busy} onChange={(e) => void patch(s, { unitId: e.target.value || null }, e.target.value ? `${s.code} به واحد ${faDigits(units.find((u) => u.id === e.target.value)?.number ?? '')} داده شد.` : `${s.code} آزاد شد.`)}>
                  <option value="">بدون واحد</option>
                  {units.map((u) => <option key={u.id} value={u.id}>واحد {faDigits(u.number)}</option>)}
                </select>
                <button className="link" type="button" disabled={busy} onClick={() => void patch(s, { kind: 'GUEST' }, `${s.code} جای مهمان شد.`)}>مهمان</button>
              </div>
            ))}
          </div>
        </Card>
      </main>
    </>
  );
}
