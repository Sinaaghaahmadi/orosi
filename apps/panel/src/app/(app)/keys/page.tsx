'use client';
import { useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Row, Skeleton } from '@/components/ui';
import { api, ApiError, type KeyDesk, type KeyItem } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { ago } from '@/lib/lobby';
import { useSession } from '@/lib/session';

const STATUS: Record<KeyItem['status'], { label: string; tone: string }> = {
  EXPECTED: { label: 'در راه لابی', tone: 'warn' },
  HELD: { label: 'در لابی', tone: 'info' },
  GIVEN: { label: 'تحویل شد', tone: 'neutral' },
  CANCELED: { label: 'لغو شد', tone: 'neutral' },
};
const whoFor = (k: KeyItem) => (k.kind === 'HANDOFF' ? `برای ${k.forName}` : 'یدک واحد');
const codeFa = (c: string) => faDigits(`${c.slice(0, 3)} ${c.slice(3)}`);

type Act = (path: string, json: unknown, done: string) => Promise<boolean>;

/** KY-01 «کلید امانتی»: the unit leaves a key for someone or as a spare; the desk holds it and hands it out against a code. */
export default function KeysPage() {
  const { buildingId, roles, unit, atDesk, crewOnly } = useSession();
  const desk = atDesk || roles.some((r) => ['MANAGER', 'BOARD', 'ADMIN'].includes(r));
  const [mine, setMine] = useState<KeyItem[] | null>(null);
  const [d, setD] = useState<KeyDesk | null>(null);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!buildingId) return;
    if (unit) api<KeyItem[]>(`/buildings/${buildingId}/keys/mine`).then(setMine).catch((e) => setError(e.message));
    if (desk) api<KeyDesk>(`/buildings/${buildingId}/keys/desk`).then(setD).catch((e) => setError(e.message));
  }, [buildingId, unit, desk, tick]);

  const act: Act = async (path, json, done) => {
    setBusy(true); setError(null); setOk(null);
    try { await api(`/buildings/${buildingId}/keys${path}`, { json }); setOk(done); setTick((t) => t + 1); return true; } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); return false; } finally { setBusy(false); }
  };

  return (
    <>
      <TopBar title="کلید امانتی" back={crewOnly ? '/lobby' : '/home'} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {desk ? (d === null ? <Skeleton h={120} n={2} /> : <Desk d={d} busy={busy} act={act} />) : null}
        {unit ? (mine === null ? <Skeleton h={120} /> : <Mine keys={mine} busy={busy} act={act} />) : null}
      </main>
    </>
  );
}

function KeyForm({ busy, onSend, units }: { busy: boolean; onSend: (json: Record<string, unknown>) => void; units?: KeyDesk['units'] }) {
  const [unitId, setUnitId] = useState('');
  const [kind, setKind] = useState<'HANDOFF' | 'SPARE'>('HANDOFF');
  const [label, setLabel] = useState('');
  const [forName, setForName] = useState('');
  const [forPhone, setForPhone] = useState('');
  const [days, setDays] = useState(7);
  const [slot, setSlot] = useState('');
  const ok = label.trim().length >= 2 && (kind === 'SPARE' || forName.trim().length > 0) && (!units || !!unitId);
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onSend({ ...(units ? { unitId, ...(slot.trim() ? { slot: slot.trim() } : {}) } : {}), kind, label: label.trim(), ...(kind === 'HANDOFF' ? { forName: forName.trim(), days, ...(forPhone.trim() ? { forPhone: forPhone.trim() } : {}) } : {}) }); }}>
      {units ? (
        <div className="field"><label htmlFor="ku">واحد</label>
          <select id="ku" value={unitId} onChange={(e) => setUnitId(e.target.value)}><option value="">—</option>{units.map((u) => <option key={u.id} value={u.id}>{faDigits(u.number)}{u.block ? ` · ${u.block}` : ''}</option>)}</select>
        </div>
      ) : null}
      <div className="filters" role="group" aria-label="نوع">
        <button type="button" aria-pressed={kind === 'HANDOFF'} onClick={() => setKind('HANDOFF')}>برای یک نفر</button>
        <button type="button" aria-pressed={kind === 'SPARE'} onClick={() => setKind('SPARE')}>کلید یدک واحد</button>
      </div>
      <div className="field"><label htmlFor="kl">کلید چه دری</label><input id="kl" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="مثلاً در اصلی واحد" /></div>
      {kind === 'HANDOFF' ? (
        <>
          <div className="grid2">
            <div className="field"><label htmlFor="kf">چه کسی برمی‌دارد</label><input id="kf" value={forName} onChange={(e) => setForName(e.target.value)} maxLength={80} placeholder="مثلاً خانم احمدی (نظافت)" /></div>
            <div className="field ltr"><label htmlFor="kp">تلفن او (اختیاری)</label><input id="kp" value={forPhone} onChange={(e) => setForPhone(e.target.value)} inputMode="tel" dir="ltr" maxLength={20} /></div>
          </div>
          <div className="field"><span>تا چند روز</span>
            <div className="filters" role="group" aria-label="مهلت">{[1, 3, 7, 14, 30].map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>{faDigits(n)} روز</button>)}</div>
          </div>
        </>
      ) : <span className="hint">کلید یدک در لابی می‌ماند و فقط با کد تحویل خود واحد داده می‌شود.</span>}
      {units ? <div className="field"><label htmlFor="ks">جای کلید در جاکلیدی</label><input id="ks" value={slot} onChange={(e) => setSlot(e.target.value)} maxLength={20} placeholder="مثلاً A-3" /></div> : null}
      <button className="btn" type="submit" disabled={busy || !ok}>{units ? 'ثبت کلید' : 'به لابی می‌سپارم'}</button>
    </form>
  );
}

function Mine({ keys, busy, act }: { keys: KeyItem[]; busy: boolean; act: Act }) {
  const [adding, setAdding] = useState(false);
  const open = keys.filter((k) => k.status === 'EXPECTED' || k.status === 'HELD');
  const past = keys.filter((k) => k.status === 'GIVEN' || k.status === 'CANCELED');
  return (
    <>
      <Card>
        <span className="lbl cardh">کلیدهای واحد من</span>
        {!adding ? <button type="button" className="btn" onClick={() => setAdding(true)}>سپردن کلید به لابی</button> : <KeyForm busy={busy} onSend={(json) => act('', json, 'ثبت شد؛ کلید را به لابی بدهید. کد تحویل را فقط به کسی بدهید که باید کلید را بردارد.').then((r) => r && setAdding(false))} />}
        <div className="list">
          {open.length === 0 ? <Empty text="کلیدی در لابی ندارید." /> : open.map((k) => (
            <div key={k.id} className="keycard">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <b>{k.label}</b><span className={`chip ${k.locked ? 'crit' : STATUS[k.status].tone}`}>{k.locked ? 'کد قفل شده' : STATUS[k.status].label}</span>
              </div>
              <span className="lbl">{whoFor(k)}{k.slot ? ` · جای ${k.slot}` : ''}{k.validUntil && k.kind === 'HANDOFF' ? ` · تا ${jalaliDate(k.validUntil)}` : ''}</span>
              {k.code ? <div className="keycode"><small>کد تحویل</small><b dir="ltr">{codeFa(k.code)}</b></div> : null}
              {k.status === 'EXPECTED' ? <button type="button" className="btn sec" disabled={busy} onClick={() => act(`/${k.id}/cancel`, {}, 'لغو شد.')}>لغو</button> : null}
            </div>
          ))}
        </div>
        <span className="lbl">لابی کد را نمی‌بیند: کسی که کلید را برمی‌دارد کد را می‌گوید. اگر لابی بدون کد تحویل بدهد، همان لحظه با پیامک خبردار می‌شوید.</span>
      </Card>
      {past.length ? (
        <Card className="sunk">
          <span className="lbl cardh">گذشته</span>
          <div className="list">{past.map((k) => <Row key={k.id} title={k.label} sub={k.status === 'GIVEN' ? `به ${k.givenTo} · ${jalaliDate(k.givenAt!)}${k.override ? ` · بدون کد: ${k.override}` : ''}` : 'لغو شد'} trailing={<span className={`chip ${k.override ? 'warn' : 'neutral'}`}>{STATUS[k.status].label}</span>} />)}</div>
        </Card>
      ) : null}
    </>
  );
}

function Desk({ d, busy, act }: { d: KeyDesk; busy: boolean; act: Act }) {
  const [adding, setAdding] = useState(false);
  const coming = d.keys.filter((k) => k.status === 'EXPECTED');
  const held = d.keys.filter((k) => k.status === 'HELD');
  const given = d.keys.filter((k) => k.status === 'GIVEN');
  return (
    <>
      <div className="tiles" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
        <div className="tile"><b>{faDigits(held.length)}</b><span>کلید در جاکلیدی</span></div>
        <div className="tile"><b>{faDigits(coming.length)}</b><span>در راه</span></div>
      </div>
      {!adding ? <button type="button" className="btn sec" onClick={() => setAdding(true)}>کلیدی بی‌خبر رسید</button> : (
        <Card><KeyForm units={d.units} busy={busy} onSend={(json) => act('/desk', json, 'ثبت شد و کد تحویل برای واحد فرستاده شد.').then((r) => r && setAdding(false))} /></Card>
      )}
      {coming.length ? (
        <Card>
          <span className="lbl cardh">در راه لابی</span>
          <div className="list">{coming.map((k) => <Receive key={k.id} k={k} busy={busy} act={act} />)}</div>
        </Card>
      ) : null}
      <Card>
        <span className="lbl cardh">در جاکلیدی</span>
        <div className="list">{held.length ? held.map((k) => <Give key={k.id} k={k} busy={busy} act={act} />) : <Empty text="کلیدی در لابی نیست." />}</div>
      </Card>
      {given.length ? (
        <Card className="sunk">
          <span className="lbl cardh">تحویل‌شده در دو روز اخیر</span>
          <div className="list">{given.map((k) => <Row key={k.id} title={`واحد ${faDigits(k.unit.number)} · ${k.label}`} sub={`به ${k.givenTo} · ${ago(k.givenAt!)}${k.override ? ` · بدون کد: ${k.override}` : ''}`} />)}</div>
        </Card>
      ) : null}
    </>
  );
}

function Receive({ k, busy, act }: { k: KeyItem; busy: boolean; act: Act }) {
  const [slot, setSlot] = useState('');
  return (
    <div className="keycard">
      <b>واحد {faDigits(k.unit.number)} · {k.label}</b>
      <span className="lbl">{whoFor(k)} · {ago(k.createdAt)}</span>
      <div className="grid2">
        <div className="field"><input aria-label="جای کلید" value={slot} onChange={(e) => setSlot(e.target.value)} maxLength={20} placeholder="جای کلید، مثلاً A-3" /></div>
        <button type="button" className="btn" disabled={busy} onClick={() => act(`/${k.id}/receive`, { slot: slot.trim() || undefined }, 'رسید ثبت شد و کد تحویل برای واحد فرستاده شد.')}>کلید رسید</button>
      </div>
    </div>
  );
}

function Give({ k, busy, act }: { k: KeyItem; busy: boolean; act: Act }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [to, setTo] = useState(k.forName ?? '');
  const [noCode, setNoCode] = useState(k.locked || k.expired);
  const [why, setWhy] = useState('');
  const tone = k.locked || k.expired ? 'crit' : 'info';
  return (
    <div className="keycard">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <b>واحد {faDigits(k.unit.number)} · {k.label}</b>
        <span className={`chip ${tone}`}>{k.locked ? 'کد قفل شده' : k.expired ? 'مهلت گذشته' : k.slot ? `جای ${k.slot}` : 'در لابی'}</span>
      </div>
      <span className="lbl">{whoFor(k)}{k.forPhone ? ` · ${faDigits(k.forPhone)}` : ''}{k.validUntil && k.kind === 'HANDOFF' ? ` · تا ${jalaliDate(k.validUntil)}` : ''}</span>
      {!open ? <button type="button" className="btn sec" onClick={() => setOpen(true)}>تحویل کلید</button> : (
        <form className="form" onSubmit={(e) => { e.preventDefault(); act(`/${k.id}/give`, { givenTo: to.trim(), ...(noCode ? { override: why.trim() } : { code }) }, 'کلید تحویل شد و واحد خبردار شد.'); }}>
          <div className="field"><label htmlFor={`to-${k.id}`}>تحویل به</label><input id={`to-${k.id}`} value={to} onChange={(e) => setTo(e.target.value)} maxLength={80} /></div>
          {!noCode ? (
            <div className="field num"><label htmlFor={`c-${k.id}`}>کدی که می‌گوید</label><input id={`c-${k.id}`} inputMode="numeric" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoComplete="off" /></div>
          ) : (
            <div className="field"><label htmlFor={`w-${k.id}`}>چرا بدون کد (به واحد پیامک می‌شود)</label><textarea id={`w-${k.id}`} rows={2} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} placeholder="مثلاً با مالک تماس گرفتم و تأیید کرد" /></div>
          )}
          <div className="grid2">
            <button className="btn" type="submit" disabled={busy || !to.trim() || (noCode ? why.trim().length < 5 : code.trim().length < 6)}>تحویل</button>
            {!k.locked && !k.expired ? <button type="button" className="btn sec" onClick={() => setNoCode(!noCode)}>{noCode ? 'با کد' : 'بدون کد'}</button> : <button type="button" className="btn sec" onClick={() => setOpen(false)}>بستن</button>}
          </div>
        </form>
      )}
    </div>
  );
}
