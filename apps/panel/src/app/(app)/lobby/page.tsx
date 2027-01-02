'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ParcelRow, VisitChip } from '@/components/Lobby';
import { Retry } from '@/components/Retry';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, type DeskNoteView, type LobbyDesk, type NoticeAudience, type Parcel, type Visit } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { asciiDigits } from '@/lib/input';
import { ago, ANSWER_FA, clock, dayFa, LOG_KIND, unitFa, VISIT_KIND } from '@/lib/lobby';
import { useSession } from '@/lib/session';

type View = 'now' | 'packages' | 'notice' | 'log';

/** LB-01 The front desk: who is at the door, what sits on the shelves, what the units asked, and the shift log. */
export default function LobbyPage() {
  const { buildingId } = useSession();
  return <StaffGate roles={['LOBBY', 'STAFF', 'MANAGER', 'BOARD']} title="میز لابی" back="/home"><Desk key={buildingId} /></StaffGate>;
}

function Desk() {
  const { buildingId, roles, crewOnly, me } = useSession();
  const [d, setD] = useState<LobbyDesk | null>(null);
  const [view, setView] = useState<View>('now');
  const [sheet, setSheet] = useState<'' | 'visitor' | 'package'>('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canNotice = roles.some((r) => r === 'LOBBY' || r === 'MANAGER' || r === 'BOARD' || r === 'ADMIN');

  const [readFailed, setReadFailed] = useState(false);
  const pendingRead = useRef<AbortController | null>(null);
  const load = useCallback((poll = false) => {
    if (!buildingId || (poll && pendingRead.current)) return;
    pendingRead.current?.abort();
    const controller = new AbortController();
    pendingRead.current = controller;
    const { signal } = controller;
    api<LobbyDesk>(`/buildings/${buildingId}/lobby/desk`, { signal })
      .then(data => { if (!signal.aborted) { setD(data); setReadFailed(false); } })
      .catch(() => { if (!signal.aborted) setReadFailed(true); })
      .finally(() => { if (pendingRead.current === controller) pendingRead.current = null; });
  }, [buildingId]);
  // the desk waits on answers from units: refresh often while the page is open
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 10_000);
    return () => { clearInterval(t); pendingRead.current?.abort(); };
  }, [load]);

  const run = (path: string, json: unknown, msg: string, after?: () => void) => {
    setBusy(true);
    setError(null);
    setOk(null);
    return api(`/buildings/${buildingId}/lobby${path}`, { json })
      .then(() => { setOk(msg); after?.(); load(); })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  };

  const asking = d?.visits.filter((v) => v.status === 'ASKING') ?? [];
  const expected = d?.visits.filter((v) => v.status === 'EXPECTED') ?? [];
  const inside = d?.visits.filter((v) => v.status === 'ADMITTED') ?? [];
  const closed = d?.visits.filter((v) => v.status === 'TURNED_AWAY' || v.status === 'LEFT') ?? [];

  return (
    <>
      <TopBar title="میز لابی" sub={d ? `${dayFa(d.date)} · ${me?.displayName ?? ''}` : undefined} back={crewOnly ? undefined : '/home'} />
      <main className="screen">
        {readFailed && <Retry message="به‌روزرسانی میز لابی ممکن نشد. اطلاعات ممکن است قدیمی باشد." retry={() => load()} />}
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        <div className="grid2">
          <button type="button" className={`btn ${sheet === 'visitor' ? '' : 'sec'}`} aria-expanded={sheet === 'visitor'} onClick={() => setSheet(sheet === 'visitor' ? '' : 'visitor')}>مراجعه‌کننده آمد</button>
          <button type="button" className={`btn ${sheet === 'package' ? '' : 'sec'}`} aria-expanded={sheet === 'package'} onClick={() => setSheet(sheet === 'package' ? '' : 'package')}>مرسوله رسید</button>
        </div>
        {d && sheet === 'visitor' ? <AnnounceForm d={d} busy={busy} onSend={(body, msg) => run('/visits', body, msg, () => setSheet(''))} /> : null}
        {d && sheet === 'package' ? <PackageForm d={d} busy={busy} onSend={(body, msg) => run('/packages', body, msg, () => setSheet(''))} /> : null}

        <Link href="/support" className="btn sec">تیکت‌های لابی و پشتیبانی</Link>
        <details className="hub"><summary>پارکینگ، کلید و بازسازی</summary>
        <Link className="btn sec" href="/parking">پارکینگ: پلاک و جای مهمان</Link>
        <div className="grid2">
          <Link className="btn sec" href="/keys">کلید امانتی</Link>
          <Link className="btn sec" href="/renovation">بازسازی: اکیپ‌ها</Link>
        </div>

        </details>
        {d ? (
          <div className="tiles four">
            <button type="button" className={`tile ${d.stats.asking ? 'warn' : ''}`} onClick={() => setView('now')}><b>{faDigits(d.stats.asking)}</b><span>منتظر جواب</span></button>
            <button type="button" className="tile" onClick={() => setView('now')}><b>{faDigits(d.stats.expected)}</b><span>در راه امروز</span></button>
            <button type="button" className="tile" onClick={() => setView('now')}><b>{faDigits(d.stats.inside)}</b><span>داخل ساختمان</span></button>
            <button type="button" className={`tile ${d.stats.stale || d.stats.perishable ? 'crit' : ''}`} onClick={() => setView('packages')}><b>{faDigits(d.stats.packages)}</b><span>مرسوله</span>{d.stats.perishable ? <span>{faDigits(d.stats.perishable)} فاسدشدنی</span> : null}</button>
          </div>
        ) : <Skeleton h={80} />}

        <div className="filters" role="group" aria-label="بخش">
          <button type="button" aria-pressed={view === 'now'} onClick={() => setView('now')}>درِ ورودی</button>
          <button type="button" aria-pressed={view === 'packages'} onClick={() => setView('packages')}>مرسوله‌ها</button>
          {canNotice ? <button type="button" aria-pressed={view === 'notice'} onClick={() => setView('notice')}>اطلاعیه</button> : null}
          <button type="button" aria-pressed={view === 'log'} onClick={() => setView('log')}>دفتر شیفت</button>
        </div>

        {!d ? <Skeleton h={64} n={3} /> : view === 'now' ? (
          <>
            {asking.length ? (
              <Card>
                <p className="lbl cardh">منتظر جواب واحد</p>
                <div className="list">{asking.map((v) => <AskingRow key={v.id} v={v} busy={busy} onMove={(to, note, msg) => run(`/visits/${v.id}/move`, { to, ...(note ? { note } : {}) }, msg)} />)}</div>
              </Card>
            ) : null}
            <Card>
              <p className="lbl cardh">در راه امروز</p>
              <div className="list">
                {expected.length + d.passes.length === 0 ? <p className="lbl" style={{ margin: 0 }}>واحدی برای امروز مهمان خبر نداده است.</p> : null}
                {expected.map((v) => (
                  <div key={v.id} className="row">
                    <span className="req-k nt vis" aria-hidden="true">مه</span>
                    <div className="grow"><span className="t">{v.name} <small className="u">{unitFa(v.unit)}</small></span><small>خبر داده‌اند{v.note ? ` · ${v.note}` : ''}</small></div>
                    <div className="trail"><button type="button" className="btn mini" disabled={busy} onClick={() => run(`/visits/${v.id}/move`, { to: 'ADMITTED' }, `${v.name} راهنمایی شد و به واحد خبر رسید.`)}>رسید</button></div>
                  </div>
                ))}
                {d.passes.map((p) => (
                  <div key={p.id} className="row">
                    <span className="req-k nt pass" aria-hidden="true">هم</span>
                    <div className="grow"><span className="t">{p.name} <small className="u">{unitFa(p.unit)}</small></span><small>مهمان همیشگی{p.from && p.to ? ` · ${faDigits(p.from)} تا ${faDigits(p.to)}` : ''}{p.note ? ` · ${p.note}` : ''}</small></div>
                    <div className="trail"><button type="button" className="btn mini" disabled={busy} onClick={() => run('/visits', { unitId: p.unit.id, name: p.name, passId: p.id }, `${p.name} وارد شد و به واحد خبر رسید.`)}>رسید</button></div>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <p className="lbl cardh">داخل ساختمان</p>
              <div className="list">
                {inside.length === 0 ? <p className="lbl" style={{ margin: 0 }}>کسی ثبت نشده است.</p> : inside.map((v) => (
                  <div key={v.id} className="row">
                    <span className="req-k nt vis" aria-hidden="true">مه</span>
                    <div className="grow"><span className="t">{v.name} <small className="u">{unitFa(v.unit)}</small></span><small>{v.kindFa} · ورود {v.arrivedAt ? clock(v.arrivedAt) : ''}{v.pass ? ' · همیشگی' : ''}</small></div>
                    <div className="trail"><button type="button" className="btn sec mini" disabled={busy} onClick={() => run(`/visits/${v.id}/move`, { to: 'LEFT' }, `خروج ${v.name} ثبت شد.`)}>رفت</button></div>
                  </div>
                ))}
              </div>
            </Card>
            {closed.length ? (
              <Card className="sunk">
                <p className="lbl cardh">امروز</p>
                <div className="list">{closed.map((v) => <div key={v.id} className="row"><div className="grow"><span className="t">{v.name} <small className="u">{unitFa(v.unit)}</small></span><small>{v.answerNote ?? v.kindFa}</small></div><div className="trail"><VisitChip v={v} /></div></div>)}</div>
              </Card>
            ) : null}
          </>
        ) : view === 'packages' ? (
          <Card>
            <p className="lbl cardh">روی قفسه ({faDigits(d.packages.length)})</p>
            <div className="list">
              {d.packages.length === 0 ? <Empty text="مرسوله‌ای در لابی نیست." /> : d.packages.map((p) => <Pickup key={p.id} p={p} busy={busy} onSend={(body, msg) => run(`/packages/${p.id}/pickup`, body, msg)} onReturn={(reason) => run(`/packages/${p.id}/return`, { reason }, 'برگشت ثبت شد و به واحد خبر رسید.')} />)}
            </div>
            <p className="lbl" style={{ margin: 0 }}>کد تحویل فقط در گوشی ساکن است. بدون کد هم می‌شود تحویل داد، به شرط نوشتن دلیل؛ واحد همان لحظه رسید تحویل را می‌بیند.</p>
          </Card>
        ) : view === 'notice' ? (
          <NoticeDesk d={d} busy={busy} onSend={(body, msg) => run('/notices', body, msg)} />
        ) : (
          <ShiftLog d={d} busy={busy} onSend={(body, msg) => run('/log', body, msg)} />
        )}
      </main>
    </>
  );
}

/** Type a unit number (Persian digits fine) and see the unit's standing note and quiet hours before you call up. */
function UnitPick({ d, value, onChange }: { d: LobbyDesk; value: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState(() => d.units.find((u) => u.id === value)?.number ?? '');
  const hits = useMemo(() => {
    const t = asciiDigits(q).toLocaleLowerCase('en-US');
    if (!t) return [];
    return d.units.filter((u) => {
      const number = asciiDigits(u.number).toLocaleLowerCase('en-US');
      const trimmed = number.replace(/^0+/, '');
      return number.includes(t) || trimmed.startsWith(t);
    }).slice(0, 6);
  }, [q, d.units]);
  const picked = d.units.find((u) => u.id === value);
  return (
    <div className="field">
      <label htmlFor="unitq">واحد</label>
      <input id="unitq" inputMode="numeric" autoComplete="off" placeholder="شمارهٔ واحد، مثلاً ۱۲۰۴" value={q} onChange={(e) => { setQ(e.target.value); onChange(''); }} />
      {!picked && hits.length ? <div className="unit-hits">{hits.map((u) => <button key={u.id} type="button" onClick={() => { onChange(u.id); setQ(u.number); }}>{faDigits(u.number)}{u.block ? <small> · {u.block}</small> : null}{u.deskNote?.quietNow ? <i> · سکوت</i> : null}</button>)}</div> : null}
      {picked ? <UnitNote u={picked} /> : null}
    </div>
  );
}

function UnitNote({ u }: { u: { number: string; block: string | null; deskNote: DeskNoteView | null } }) {
  return (
    <div className="unit-card">
      <b>{unitFa(u)}</b>
      {u.deskNote?.quietNow ? <span className="chip warn">ساعت سکوت تا {faDigits(u.deskNote.quietTo ?? '')}؛ فقط در اپ خبر می‌رسد</span> : null}
      {u.deskNote?.text ? <small>«{u.deskNote.text}»</small> : <small>یادداشتی برای لابی ندارد.</small>}
    </div>
  );
}

function AnnounceForm({ d, busy, onSend }: { d: LobbyDesk; busy: boolean; onSend: (body: unknown, msg: string) => void }) {
  const [unitId, setUnitId] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('GUEST');
  const [note, setNote] = useState('');
  const [plate, setPlate] = useState('');
  const passes = d.passes.filter((p) => p.unit.id === unitId);
  const expected = d.visits.filter((v) => v.status === 'EXPECTED' && v.unit.id === unitId);
  return (
    <Card className="sheet">
      <form className="form" onSubmit={(e) => { e.preventDefault(); onSend({ unitId, name: name.trim(), kind, ...(note.trim() ? { note: note.trim() } : {}), ...(plate.trim() ? { plate: plate.trim() } : {}) }, `از واحد پرسیدیم؛ جواب همین‌جا می‌آید.`); }}>
        <UnitPick d={d} value={unitId} onChange={setUnitId} />
        {passes.length || expected.length ? (
          <div className="banner info">
            <b>این واحد امروز منتظر کسی است:</b>
            {passes.map((p) => <button key={p.id} type="button" className="btn mini" disabled={busy} onClick={() => onSend({ unitId, name: p.name, passId: p.id }, `${p.name} وارد شد؛ به واحد خبر رسید.`)}>{p.name} (همیشگی) · ورود</button>)}
            {expected.map((v) => <span key={v.id}>{v.name}: از فهرست «در راه امروز» دکمهٔ «رسید» را بزنید.</span>)}
          </div>
        ) : null}
        <div className="filters" role="group" aria-label="نوع">{VISIT_KIND.map((k) => <button key={k.k} type="button" aria-pressed={kind === k.k} onClick={() => setKind(k.k)}>{k.fa}</button>)}</div>
        <div className="field"><label htmlFor="vn">نام</label><input id="vn" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="مثلاً آقای کریمی" /></div>
        <div className="grid2">
          <div className="field"><label htmlFor="vno">توضیح</label><input id="vno" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="اختیاری" /></div>
          <div className="field"><label htmlFor="vp">پلاک</label><input id="vp" value={plate} onChange={(e) => setPlate(e.target.value)} maxLength={20} placeholder="اختیاری" /></div>
        </div>
        <button className="btn" type="submit" disabled={busy || !unitId || name.trim().length < 2}>بپرس از واحد</button>
        <p className="lbl" style={{ margin: 0 }}>واحد در اپ با یک لمس جواب می‌دهد: بفرستید بالا، صبر کنند، یا راه ندهید.</p>
      </form>
    </Card>
  );
}

function AskingRow({ v, busy, onMove }: { v: Visit; busy: boolean; onMove: (to: 'ADMITTED' | 'TURNED_AWAY', note: string | undefined, msg: string) => void }) {
  const [phone, setPhone] = useState(false);
  const [note, setNote] = useState('');
  const yes = v.answer === 'ADMIT';
  return (
    <div className={`row asking ${v.answer ? `a-${v.answer.toLowerCase()}` : ''}`}>
      <span className="ring" aria-hidden="true" />
      <div className="grow">
        <span className="t">{v.name} <small className="u">{unitFa(v.unit)}</small></span>
        <small>{v.kindFa} · پرسیده شد {v.askedAt ? ago(v.askedAt) : ''}</small>
        {v.answer ? <small className="ans">جواب واحد: «{ANSWER_FA[v.answer]}»{v.answerNote ? ` · ${v.answerNote}` : ''}{v.answeredBy ? ` (${v.answeredBy})` : ''}</small> : <small className="when">هنوز جواب نداده‌اند…</small>}
        {v.deskNote?.text ? <small className="dn">یادداشت واحد: {v.deskNote.text}</small> : null}
        {phone ? (
          <div className="inline">
            <input aria-label="چطور اجازه داد" placeholder="مثلاً تلفنی تأیید کرد" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
            <button type="button" className="btn mini" disabled={busy || note.trim().length < 4} onClick={() => onMove('ADMITTED', note.trim(), `${v.name} راهنمایی شد.`)}>ثبت</button>
          </div>
        ) : null}
      </div>
      <div className="trail col">
        {yes ? <button type="button" className="btn mini" disabled={busy} onClick={() => onMove('ADMITTED', undefined, `${v.name} راهنمایی شد.`)}>راهنمایی شد</button> : <button type="button" className="btn sec mini" onClick={() => setPhone((x) => !x)}>اجازهٔ تلفنی</button>}
        <button type="button" className="btn sec mini crit-t" disabled={busy} onClick={() => onMove('TURNED_AWAY', undefined, 'ثبت شد: راه داده نشد.')}>رفت / راه ندادیم</button>
      </div>
    </div>
  );
}

function PackageForm({ d, busy, onSend }: { d: LobbyDesk; busy: boolean; onSend: (body: unknown, msg: string) => void }) {
  const [unitId, setUnitId] = useState('');
  const [carrier, setCarrier] = useState('');
  const [desc, setDesc] = useState('');
  const [shelf, setShelf] = useState('');
  const [cold, setCold] = useState(false);
  const carriers = ['پست', 'تیپاکس', 'دیجی‌کالا', 'اسنپ‌باکس', 'پیک رستوران'];
  return (
    <Card className="sheet">
      <form className="form" onSubmit={(e) => { e.preventDefault(); onSend({ unitId, ...(carrier.trim() ? { carrier: carrier.trim() } : {}), ...(desc.trim() ? { description: desc.trim() } : {}), ...(shelf.trim() ? { shelf: shelf.trim() } : {}), perishable: cold }, 'ثبت شد. کد تحویل برای ساکنان واحد فرستاده شد.'); }}>
        <UnitPick d={d} value={unitId} onChange={setUnitId} />
        <div className="filters" role="group" aria-label="فرستنده">{carriers.map((c) => <button key={c} type="button" aria-pressed={carrier === c} onClick={() => setCarrier(carrier === c ? '' : c)}>{c}</button>)}</div>
        <div className="grid2">
          <div className="field"><label htmlFor="pd">چه چیزی</label><input id="pd" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} placeholder="کارتن بزرگ، پاکت…" /></div>
          <div className="field"><label htmlFor="ps">قفسه</label><input id="ps" value={shelf} onChange={(e) => setShelf(e.target.value)} maxLength={20} placeholder="مثلاً A3" /></div>
        </div>
        <label className="check"><input type="checkbox" checked={cold} onChange={(e) => setCold(e.target.checked)} /> فاسدشدنی است (غذا، دارو): فوری خبر بده و ۳ ساعت بعد دوباره یادآوری کن</label>
        <button className="btn" type="submit" disabled={busy || !unitId}>ثبت و خبر به واحد</button>
      </form>
    </Card>
  );
}

function Pickup({ p, busy, onSend, onReturn }: { p: Parcel; busy: boolean; onSend: (body: unknown, msg: string) => void; onReturn: (reason: string) => void }) {
  const [open, setOpen] = useState<'' | 'code' | 'nocode' | 'return'>('');
  const [code, setCode] = useState('');
  const [by, setBy] = useState('');
  const [why, setWhy] = useState('');
  return (
    <div className="parcel-wrap">
      <ParcelRow p={p} desk trailing={<button type="button" className="btn mini" onClick={() => setOpen(open ? '' : 'code')}>{open ? 'بستن' : 'تحویل'}</button>} />
      {open ? (
        <form className="form pick" onSubmit={(e) => { e.preventDefault(); if (open === 'return') onReturn(why.trim()); else onSend({ by: by.trim(), ...(open === 'code' ? { code } : { override: why.trim() }) }, `مرسولهٔ ${unitFa(p.unit)} تحویل شد و رسیدش برای واحد رفت.`); }}>
          <div className="filters" role="group" aria-label="روش">
            <button type="button" aria-pressed={open === 'code'} onClick={() => setOpen('code')}>با کد</button>
            <button type="button" aria-pressed={open === 'nocode'} onClick={() => setOpen('nocode')}>بدون کد</button>
            <button type="button" aria-pressed={open === 'return'} onClick={() => setOpen('return')}>برگشت به فرستنده</button>
          </div>
          {open !== 'return' ? <div className="field"><label htmlFor={`by-${p.id}`}>تحویل‌گیرنده</label><input id={`by-${p.id}`} value={by} onChange={(e) => setBy(e.target.value)} maxLength={60} placeholder="نام کسی که می‌برد" /></div> : null}
          {open === 'code' ? <div className="field ltr otp"><label htmlFor={`c-${p.id}`}>کد ۴ رقمی از گوشی ساکن</label><input id={`c-${p.id}`} inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(asciiDigits(e.target.value))} /></div> : null}
          {open !== 'code' ? <div className="field"><label htmlFor={`w-${p.id}`}>{open === 'return' ? 'دلیل برگشت' : 'چرا بدون کد؟ (واحد این را می‌خواند)'}</label><input id={`w-${p.id}`} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} /></div> : null}
          <button className="btn" type="submit" disabled={busy || (open === 'code' ? code.length !== 4 || by.trim().length < 2 : open === 'nocode' ? why.trim().length < 5 || by.trim().length < 2 : why.trim().length < 3)}>{open === 'return' ? 'ثبت برگشت' : 'تحویل شد'}</button>
        </form>
      ) : null}
    </div>
  );
}

function NoticeDesk({ d, busy, onSend }: { d: LobbyDesk; busy: boolean; onSend: (body: unknown, msg: string) => Promise<void> | void }) {
  const [to, setTo] = useState<'all' | 'blocks' | 'units'>('all');
  const [blocks, setBlocks] = useState<string[]>([]);
  const [unitsText, setUnitsText] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [urgent, setUrgent] = useState(false);
  const nums = asciiDigits(unitsText.replace(/[،,]/g, ' ').replace(/\s+/g, ',')).split(',').filter(Boolean);
  const unitIds = d.units.filter((u) => nums.some((n) => u.number === n || u.number.replace(/^0+/, '') === n.replace(/^0+/, ''))).map((u) => u.id);
  const audience: NoticeAudience | null = to === 'all' ? { all: true } : to === 'blocks' ? (blocks.length ? { blocks } : null) : unitIds.length ? { units: unitIds } : null;
  const reach = to === 'all' ? d.units.length : to === 'blocks' ? d.units.filter((u) => u.block && blocks.includes(u.block)).length : unitIds.length;
  const sayTo = (a: NoticeAudience) => ('all' in a ? 'همهٔ ساختمان' : 'blocks' in a ? `بلوک ${a.blocks.join('، ')}` : `${faDigits(a.units.length)} واحد`);
  return (
    <>
      <Card>
        <p className="lbl cardh">اطلاعیهٔ تازه</p>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (audience) void Promise.resolve(onSend({ title: title.trim(), ...(body.trim() ? { body: body.trim() } : {}), audience, urgent }, `برای ${faDigits(reach)} واحد فرستاده شد.`)).then(() => { setTitle(''); setBody(''); setUrgent(false); }); }}>
          <div className="filters" role="group" aria-label="گیرنده">
            <button type="button" aria-pressed={to === 'all'} onClick={() => setTo('all')}>همه</button>
            {d.blocks.length ? <button type="button" aria-pressed={to === 'blocks'} onClick={() => setTo('blocks')}>بلوک</button> : null}
            <button type="button" aria-pressed={to === 'units'} onClick={() => setTo('units')}>واحدهای خاص</button>
          </div>
          {to === 'blocks' ? <div className="wk wide" role="group" aria-label="بلوک‌ها">{d.blocks.map((b) => <button key={b} type="button" aria-pressed={blocks.includes(b)} onClick={() => setBlocks((x) => x.includes(b) ? x.filter((y) => y !== b) : [...x, b])}>بلوک {b}</button>)}</div> : null}
          {to === 'units' ? <div className="field"><label htmlFor="nu">شمارهٔ واحدها</label><input id="nu" inputMode="numeric" placeholder="مثلاً ۱۲۰۴، ۰۸۰۲" value={unitsText} onChange={(e) => setUnitsText(e.target.value)} /><span className="hint">{faDigits(unitIds.length)} واحد پیدا شد</span></div> : null}
          <div className="field"><label htmlFor="nti">عنوان</label><input id="nti" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="مثلاً قطعی آب فردا ۹ تا ۱۲" /></div>
          <div className="field"><label htmlFor="nb">متن</label><textarea id="nb" rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} /></div>
          <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> فوری: پیامک هم برود، حتی در ساعت سکوت</label>
          <button className="btn" type="submit" disabled={busy || !audience || title.trim().length < 3}>فرستادن به {faDigits(reach)} واحد</button>
        </form>
      </Card>
      <Card>
        <p className="lbl cardh">فرستاده‌ها</p>
        <div className="list">
          {d.notices.length === 0 ? <p className="lbl" style={{ margin: 0 }}>هنوز اطلاعیه‌ای نفرستاده‌اید.</p> : d.notices.map((n) => (
            <div key={n.id} className="row">
              <span className="req-k nt ntc" aria-hidden="true">اط</span>
              <div className="grow"><span className="t">{n.title}{n.urgent ? <b className="urg"> · فوری</b> : null}</span><small>{sayTo(n.audience)} · {n.by ?? ''} · {ago(n.at)}</small></div>
              <div className="trail"><span className="reads"><b>{faDigits(n.read)} نفر</b><small>از {faDigits(n.recipients)} خواندند</small></span></div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

function ShiftLog({ d, busy, onSend }: { d: LobbyDesk; busy: boolean; onSend: (body: unknown, msg: string) => Promise<void> | void }) {
  const [kind, setKind] = useState<'note' | 'handover' | 'incident'>('note');
  const [text, setText] = useState('');
  return (
    <>
      <Card>
        <form className="form" onSubmit={(e) => { e.preventDefault(); void Promise.resolve(onSend({ kind, text: text.trim() }, kind === 'incident' ? 'ثبت شد و همین حالا به مدیر و هیئت‌مدیره خبر رسید.' : 'در دفتر شیفت ثبت شد.')).then(() => setText('')); }}>
          <div className="filters" role="group" aria-label="نوع">{(Object.keys(LOG_KIND) as (keyof typeof LOG_KIND)[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{LOG_KIND[k].fa}</button>)}</div>
          <div className="field"><label htmlFor="lt">{kind === 'handover' ? 'برای شیفت بعد' : kind === 'incident' ? 'چه شد؟ (به مدیر و هیئت‌مدیره خبر می‌رسد)' : 'یادداشت'}</label><textarea id="lt" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} /></div>
          <button className={`btn ${kind === 'incident' ? 'crit' : ''}`} type="submit" disabled={busy || text.trim().length < 2}>ثبت در دفتر</button>
          <p className="lbl" style={{ margin: 0 }}>دفتر شیفت پاک یا ویرایش نمی‌شود؛ هر سطر با نام و ساعت می‌ماند.</p>
        </form>
      </Card>
      <Card>
        <ol className="timeline">
          {d.log.map((l) => <li key={l.id} className={l.kind === 'incident' ? 'internal' : ''}><i /><div><span className={`chip ${LOG_KIND[l.kind]?.tone ?? 'neutral'}`}>{LOG_KIND[l.kind]?.fa ?? l.kind}</span> <b>{l.by}</b> <small className="lbl">{ago(l.at)}</small><p style={{ margin: '4px 0 0' }}>{l.text}</p></div></li>)}
        </ol>
      </Card>
    </>
  );
}
