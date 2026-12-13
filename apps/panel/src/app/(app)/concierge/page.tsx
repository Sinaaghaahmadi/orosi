'use client';
import { useCallback, useEffect, useState } from 'react';
import { ParcelRow, VisitAsk, VisitChip } from '@/components/Lobby';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Eyebrow, Skeleton } from '@/components/ui';
import { api, type LobbyMine } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { dayFa, daysFa, tehranDay, WEEK_SHORT } from '@/lib/lobby';
import { useSession } from '@/lib/session';

/** LB-02 «لابی من» for a resident: packages with their pickup code, guests on the way, standing guests, and a note to the desk. */
export default function ConciergePage() {
  const { buildingId } = useSession();
  const [data, setData] = useState<LobbyMine | null>(null);
  const [unitPick, setUnitPick] = useState('');
  const [panel, setPanel] = useState<'' | 'guest' | 'pass' | 'note'>('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // forms
  const [gName, setGName] = useState('');
  const [gOn, setGOn] = useState(0);
  const [gNote, setGNote] = useState('');
  const [pName, setPName] = useState('');
  const [pDays, setPDays] = useState<number[]>([]);
  const [pFrom, setPFrom] = useState('');
  const [pTo, setPTo] = useState('');
  const [pNote, setPNote] = useState('');
  const [nText, setNText] = useState<string | null>(null);
  const [qFrom, setQFrom] = useState<string | null>(null);
  const [qTo, setQTo] = useState<string | null>(null);

  const load = useCallback(() => {
    if (buildingId) api<LobbyMine>(`/buildings/${buildingId}/lobby/mine`).then(setData).catch((e) => setError(e.message));
  }, [buildingId]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);

  const unitId = unitPick || data?.units[0]?.id || '';
  const units = data?.units ?? [];
  const inUnit = <T extends { unit?: { id: string }; unitId?: string }>(x: T) => (x.unit?.id ?? x.unitId) === unitId;
  const note = data?.notes.find((n) => n.unitId === unitId) ?? null;
  const asks = data?.visits.filter((v) => v.status === 'ASKING' && inUnit(v)) ?? [];
  const waiting = data?.packages.filter((p) => p.status === 'WAITING' && inUnit(p)) ?? [];
  const coming = data?.visits.filter((v) => v.status === 'EXPECTED' && inUnit(v)) ?? [];
  const passes = data?.passes.filter(inUnit) ?? [];
  const history = data ? [...data.visits.filter((v) => !['ASKING', 'EXPECTED'].includes(v.status) && inUnit(v))] : [];
  const handed = data?.packages.filter((p) => p.status !== 'WAITING' && inUnit(p)) ?? [];

  const run = (path: string, init: { json?: unknown; method?: string }, msg: string, after?: () => void) => {
    setBusy(true);
    setError(null);
    setOk(null);
    api(`/buildings/${buildingId}/lobby${path}`, init)
      .then(() => { setOk(msg); setPanel(''); after?.(); load(); })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  };

  if (data && !units.length) return <><TopBar title="لابی من" back="/home" /><main className="screen"><Empty text="این بخش برای ساکنان واحدهاست." /></main></>;

  return (
    <>
      <TopBar title="لابی من" sub="مرسوله، مهمان و پیام به لابی" back="/home" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {units.length > 1 ? (
          <div className="filters" role="group" aria-label="واحد">
            {units.map((u) => <button key={u.id} type="button" aria-pressed={u.id === unitId} onClick={() => setUnitPick(u.id)}>واحد {faDigits(u.number)}</button>)}
          </div>
        ) : null}

        {asks.map((v) => <VisitAsk key={v.id} v={v} onDone={load} />)}

        <Card className="royal">
          <Eyebrow brand="لابی">مرسوله‌های منتظر شما</Eyebrow>
          {!data ? <Skeleton h={60} /> : waiting.length === 0 ? <p className="lbl" style={{ margin: 0 }}>چیزی در لابی منتظر شما نیست.</p> : (
            <div className="list">
              {waiting.map((p) => <ParcelRow key={p.id} p={p} trailing={<span className="code" aria-label={`کد تحویل ${p.code}`}><small>کد تحویل</small><b>{faDigits(p.code ?? '')}</b></span>} />)}
            </div>
          )}
          <p className="lbl" style={{ margin: 0 }}>کد را فقط به کسی بدهید که مرسوله را برایتان می‌گیرد. هر تحویل همان لحظه این‌جا خبر داده می‌شود.</p>
        </Card>

        <Card>
          <div className="head-row"><p className="lbl cardh">مهمان‌های در راه</p><button type="button" className="link" onClick={() => setPanel(panel === 'guest' ? '' : 'guest')}>{panel === 'guest' ? 'بستن' : 'خبر دادن به لابی'}</button></div>
          {panel === 'guest' ? (
            <form className="form" onSubmit={(e) => { e.preventDefault(); run('/visits/expect', { json: { unitId, name: gName.trim(), on: tehranDay(gOn), ...(gNote.trim() ? { note: gNote.trim() } : {}) } }, `به لابی گفتیم ${gName.trim()} ${gOn === 0 ? 'امروز' : dayFa(tehranDay(gOn))} می‌آید.`, () => { setGName(''); setGNote(''); }); }}>
              <div className="field"><label htmlFor="gn">نام مهمان</label><input id="gn" value={gName} onChange={(e) => setGName(e.target.value)} maxLength={60} required /></div>
              <div className="days" role="tablist" aria-label="روز آمدن">
                {[0, 1, 2, 3, 4, 5, 6].map((d) => <button key={d} type="button" role="tab" aria-selected={gOn === d} onClick={() => setGOn(d)}><small>{d === 0 ? 'امروز' : d === 1 ? 'فردا' : dayFa(tehranDay(d)).split(' ')[0]}</small><b>{faDigits(Number(tehranDay(d).slice(8)))}</b></button>)}
              </div>
              <div className="field"><label htmlFor="gnote">برای لابی (اختیاری)</label><input id="gnote" placeholder="مثلاً با ماشین می‌آید، پارکینگ مهمان" value={gNote} onChange={(e) => setGNote(e.target.value)} maxLength={200} /></div>
              <button className="btn" type="submit" disabled={busy || gName.trim().length < 2}>خبر بده</button>
            </form>
          ) : null}
          <div className="list">
            {!data ? <Skeleton h={56} /> : coming.length === 0 ? <p className="lbl" style={{ margin: 0 }}>مهمانی در راه نیست. اگر خبر بدهید، لابی بی‌معطلی راهنمایی‌اش می‌کند.</p> : coming.map((v) => (
              <div key={v.id} className="row">
                <span className="req-k nt vis" aria-hidden="true">مه</span>
                <div className="grow"><span className="t">{v.name}</span><small>{v.expectedOn ? dayFa(v.expectedOn) : ''}{v.note ? ` · ${v.note}` : ''}</small></div>
                <div className="trail"><button type="button" className="link crit-t" disabled={busy} onClick={() => run(`/visits/${v.id}/cancel`, { json: {} }, 'لغو شد.')}>لغو</button></div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="head-row"><p className="lbl cardh">مهمان‌های همیشگی</p><button type="button" className="link" onClick={() => setPanel(panel === 'pass' ? '' : 'pass')}>{panel === 'pass' ? 'بستن' : 'افزودن'}</button></div>
          <p className="lbl" style={{ margin: 0 }}>پرستار، نظافت، معلم: در روزها و ساعت‌هایی که تعیین می‌کنید بی‌پرسش بالا می‌آیند و فقط به شما خبر می‌رسد.</p>
          {panel === 'pass' ? (
            <form className="form" onSubmit={(e) => { e.preventDefault(); run('/passes', { json: { unitId, name: pName.trim(), days: pDays, ...(pFrom && pTo ? { from: pFrom, to: pTo } : {}), ...(pNote.trim() ? { note: pNote.trim() } : {}) } }, `${pName.trim()} به مهمان‌های همیشگی اضافه شد.`, () => { setPName(''); setPDays([]); setPFrom(''); setPTo(''); setPNote(''); }); }}>
              <div className="field"><label htmlFor="pn">نام</label><input id="pn" value={pName} onChange={(e) => setPName(e.target.value)} maxLength={60} required /></div>
              <div className="field"><span>روزها (هیچ‌کدام یعنی هر روز)</span>
                <div className="wk" role="group" aria-label="روزهای هفته">{WEEK_SHORT.map((d, i) => <button key={i} type="button" aria-pressed={pDays.includes(i)} onClick={() => setPDays((x) => x.includes(i) ? x.filter((y) => y !== i) : [...x, i])}>{d}</button>)}</div>
              </div>
              <div className="grid2">
                <div className="field ltr"><label htmlFor="pf">از ساعت</label><input id="pf" type="time" value={pFrom} onChange={(e) => setPFrom(e.target.value)} /></div>
                <div className="field ltr"><label htmlFor="pt">تا ساعت</label><input id="pt" type="time" value={pTo} onChange={(e) => setPTo(e.target.value)} /></div>
              </div>
              <div className="field"><label htmlFor="pno">برای لابی (اختیاری)</label><input id="pno" placeholder="مثلاً کلید را از لابی بگیرد" value={pNote} onChange={(e) => setPNote(e.target.value)} maxLength={200} /></div>
              <button className="btn" type="submit" disabled={busy || pName.trim().length < 2}>افزودن</button>
            </form>
          ) : null}
          <div className="list">
            {passes.map((p) => (
              <div key={p.id} className="row">
                <span className="req-k nt pass" aria-hidden="true">هم</span>
                <div className="grow"><span className="t">{p.name}</span><small>{daysFa(p.days)}{p.from && p.to ? ` · ${faDigits(p.from)} تا ${faDigits(p.to)}` : ''}{p.note ? ` · ${p.note}` : ''}</small></div>
                <div className="trail"><button type="button" className="link crit-t" disabled={busy} onClick={() => run(`/passes/${p.id}`, { method: 'DELETE' }, `${p.name} از فهرست برداشته شد.`)}>حذف</button></div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="head-row"><p className="lbl cardh">پیام همیشگی به لابی</p><button type="button" className="link" onClick={() => { setPanel(panel === 'note' ? '' : 'note'); setNText(note?.text ?? ''); setQFrom(note?.quietFrom ?? ''); setQTo(note?.quietTo ?? ''); }}>{panel === 'note' ? 'بستن' : 'ویرایش'}</button></div>
          {panel === 'note' ? (
            <form className="form" onSubmit={(e) => { e.preventDefault(); run('/note', { method: 'PUT', json: { unitId, text: nText ?? '', ...(qFrom && qTo ? { quietFrom: qFrom, quietTo: qTo } : {}) } }, 'لابی از این به بعد همین را می‌بیند.'); }}>
              <div className="field"><label htmlFor="nt">لابی هر بار که کاری با واحد شما دارد این را می‌بیند</label><textarea id="nt" rows={3} maxLength={500} placeholder="مثلاً زنگ نزنید، فقط از اپ خبر دهید" value={nText ?? ''} onChange={(e) => setNText(e.target.value)} /></div>
              <div className="grid2">
                <div className="field ltr"><label htmlFor="qf">ساعت سکوت از</label><input id="qf" type="time" value={qFrom ?? ''} onChange={(e) => setQFrom(e.target.value)} /></div>
                <div className="field ltr"><label htmlFor="qt">تا</label><input id="qt" type="time" value={qTo ?? ''} onChange={(e) => setQTo(e.target.value)} /></div>
              </div>
              <p className="lbl" style={{ margin: 0 }}>در ساعت سکوت پیامک نمی‌آید و خبرها فقط در اپ می‌ماند؛ کارهای فوری مثل مرسولهٔ فاسدشدنی یا مهمان دم در همچنان خبر داده می‌شوند.</p>
              <button className="btn" type="submit" disabled={busy}>ذخیره</button>
            </form>
          ) : note?.text || note?.quietFrom ? (
            <div className="dnote">{note.text ? <p style={{ margin: 0 }}>«{note.text}»</p> : null}{note.quietFrom && note.quietTo ? <small className="lbl">ساعت سکوت: {faDigits(note.quietFrom)} تا {faDigits(note.quietTo)}</small> : null}</div>
          ) : <p className="lbl" style={{ margin: 0 }}>پیامی ننوشته‌اید.</p>}
        </Card>

        {history.length || handed.length ? (
          <Card className="sunk">
            <p className="lbl cardh">هفتهٔ اخیر</p>
            <div className="list">
              {history.map((v) => <div key={v.id} className="row"><span className="req-k nt vis" aria-hidden="true">مه</span><div className="grow"><span className="t">{v.name}</span><small>{v.kindFa}{v.answeredBy ? ` · جواب: ${v.answeredBy}` : ''}{v.answerNote ? ` · ${v.answerNote}` : ''}</small></div><div className="trail"><VisitChip v={v} /></div></div>)}
              {handed.map((p) => <ParcelRow key={p.id} p={p} />)}
            </div>
          </Card>
        ) : null}
      </main>
    </>
  );
}
