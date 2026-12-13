'use client';
import { useEffect, useState } from 'react';
import { PlateInput, type PlateParts, PlateView, emptyPlate, plateOf } from '@/components/Plate';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Eyebrow, Row, Skeleton } from '@/components/ui';
import { api, ApiError, type GuestSpotDay, type ParkingMine, type PlateLookup } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { ago, tehranDay } from '@/lib/lobby';
import { useSession } from '@/lib/session';

const hm = (iso: string) => faDigits(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)));
const dayFa = (plus: number) => {
  if (plus < 2) return plus === 0 ? 'امروز' : 'فردا';
  const iso = new Date(`${tehranDay(plus)}T12:00:00+03:30`).toISOString();
  return `${jalaliDate(iso, { weekday: 'long' })} ${jalaliDate(iso, { day: 'numeric' })}`;
};

/** PK-01 «پارکینگ»: the unit's spaces and cars, guest spaces by the hour, «a car is blocking mine», and the desk's plate lookup. */
export default function ParkingPage() {
  const { buildingId, roles, unit, atDesk } = useSession();
  const desk = atDesk || roles.some((r) => ['MANAGER', 'BOARD', 'ADMIN'].includes(r));
  const [data, setData] = useState<ParkingMine | null>(null);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = () => setTick((t) => t + 1);

  useEffect(() => {
    if (buildingId && unit) api<ParkingMine>(`/buildings/${buildingId}/parking/mine`).then(setData).catch((e) => setError(e.message));
  }, [buildingId, unit, tick]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setError(null); setOk(null);
    try { const r = await fn(); setOk(typeof r === 'string' ? r : done); reload(); } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); } finally { setBusy(false); }
  };

  return (
    <>
      <TopBar title="پارکینگ" back="/home" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {desk ? <DeskLookup buildingId={buildingId} /> : null}
        {unit ? (data === null ? <Skeleton h={120} n={3} /> : <Resident data={data} buildingId={buildingId!} busy={busy} act={act} />) : null}
        {desk ? <GuestBoard buildingId={buildingId} tick={tick} /> : null}
      </main>
    </>
  );
}

function Resident({ data, buildingId, busy, act }: { data: ParkingMine; buildingId: string; busy: boolean; act: (fn: () => Promise<unknown>, done: string) => Promise<void> }) {
  const [addFor, setAddFor] = useState<string | null>(null);
  const [plate, setPlate] = useState<PlateParts>(emptyPlate);
  const [label, setLabel] = useState('');
  const [holding, setHolding] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [bPlate, setBPlate] = useState<PlateParts>(emptyPlate);
  const [bNote, setBNote] = useState('');
  const open = data.alertsOnMe.filter((a) => !a.answer);
  const many = data.units.length > 1;

  return (
    <>
      {open.map((a) => (
        <Card key={a.id} id={`alert-${a.id}`} className="royal">
          <Eyebrow brand="فوری">{ago(a.createdAt)}</Eyebrow>
          <b>خودروی شما راه یک خودرو را بسته است</b>
          <PlateView plate={a.plate} />
          {a.note ? <span className="lbl">{a.note}</span> : null}
          <button className="btn" type="button" disabled={busy} onClick={() => void act(() => api(`/buildings/${buildingId}/parking/alerts/${a.id}/coming`, { json: {} }), 'به کسی که خبر داد گفتیم در راهید.')}>دارم می‌آیم</button>
        </Card>
      ))}

      {data.units.map((u) => (
        <Card key={u.id}>
          <span className="lbl cardh">{many ? `واحد ${faDigits(u.number)}` : 'جای پارک و خودروها'}</span>
          {u.spots.length ? <div className="chips">{u.spots.map((s) => <span key={s.id} className="chip info">جای {s.code}{s.level ? ` · طبقهٔ ${faDigits(s.level)}` : ''}</span>)}</div> : <span className="lbl">جای پارک اختصاصی برای این واحد ثبت نشده است.</span>}
          <div className="list">
            {u.vehicles.map((v) => (
              <Row key={v.id} title={<PlateView plate={v.plate} />} sub={v.label ?? undefined} trailing={<button className="link" type="button" disabled={busy} onClick={() => void act(() => api(`/buildings/${buildingId}/parking/vehicles/${v.id}`, { method: 'DELETE' }), 'خودرو برداشته شد.')}>برداشتن</button>} />
            ))}
          </div>
          {addFor === u.id ? (
            <form className="form" onSubmit={(e) => { e.preventDefault(); const p = plateOf(plate); if (p) void act(() => api(`/buildings/${buildingId}/parking/vehicles`, { json: { unitId: u.id, plate: p, ...(label.trim() ? { label: label.trim() } : {}) } }), 'خودرو ثبت شد.').then(() => { setAddFor(null); setPlate(emptyPlate); setLabel(''); }); }}>
              <PlateInput idPrefix={`v-${u.id}`} value={plate} onChange={setPlate} />
              <div className="field"><label htmlFor={`lb-${u.id}`}>مدل و رنگ (اختیاری)</label><input id={`lb-${u.id}`} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="مثلاً پژو ۲۰۶ نقره‌ای" /></div>
              <div className="grid2"><button className="btn sec" type="button" onClick={() => setAddFor(null)}>انصراف</button><button className="btn" type="submit" disabled={busy || !plateOf(plate)}>ثبت خودرو</button></div>
            </form>
          ) : u.vehicles.length < data.limits.vehiclesPerUnit ? <button className="btn sec" type="button" onClick={() => setAddFor(u.id)}>+ ثبت خودرو</button> : null}
          <span className="lbl">با پلاک ثبت‌شده، لابی صاحب خودرو را پیدا می‌کند و اگر خودروی شما راهی را بسته باشد، فقط به خود شما خبر می‌رسد.</span>
        </Card>
      ))}

      <Card>
        <span className="lbl cardh">جای مهمان</span>
        {data.guestSpots === 0 ? <Empty text="ساختمان جای پارک مهمان تعریف نکرده است." /> : (
          <>
            <div className="list">
              {data.holds.length === 0 ? <span className="lbl">نوبتی ندارید. هر واحد هم‌زمان تا {faDigits(data.limits.holdsPerUnit)} نوبت می‌گیرد.</span> : data.holds.map((h) => (
                <Row key={h.id} title={`جای ${h.spot} · ${jalaliDate(h.startsAt, { weekday: 'long', day: 'numeric', month: 'long' })}`} sub={`${hm(h.startsAt)} تا ${hm(h.endsAt)}${h.guestName ? ` · ${h.guestName}` : ''}`} trailing={<>{h.plate ? <PlateView plate={h.plate} /> : null}<button className="link" type="button" disabled={busy} onClick={() => void act(() => api(`/buildings/${buildingId}/parking/holds/${h.id}/cancel`, { json: {} }), 'نوبت لغو شد.')}>لغو</button></>} />
              ))}
            </div>
            {holding ? <HoldForm data={data} buildingId={buildingId} busy={busy} act={act} onDone={() => setHolding(false)} /> : <button className="btn" type="button" onClick={() => setHolding(true)}>گرفتن جای مهمان</button>}
          </>
        )}
      </Card>

      <Card>
        <span className="lbl cardh">خودرویی راهم را بسته</span>
        {blocked ? (
          <form className="form" onSubmit={(e) => { e.preventDefault(); const p = plateOf(bPlate); if (p) void act(async () => { const r = await api<{ told: 'unit' | 'desk' }>(`/buildings/${buildingId}/parking/alerts`, { json: { plate: p, ...(bNote.trim() ? { note: bNote.trim() } : {}) } }); return r.told === 'desk' ? 'این پلاک در ساختمان ثبت نیست؛ به لابی و سرایدار خبر دادیم.' : undefined; }, 'به صاحب خودرو، داخل اپ و با پیامک، خبر دادیم. وقتی راه بیفتد همین‌جا می‌بینید.').then(() => { setBlocked(false); setBPlate(emptyPlate); setBNote(''); }); }}>
            <PlateInput idPrefix="bl" value={bPlate} onChange={setBPlate} />
            <div className="field"><label htmlFor="bn">کجا؟ (اختیاری)</label><input id="bn" value={bNote} onChange={(e) => setBNote(e.target.value)} maxLength={140} placeholder="مثلاً جلوی جای P-12" /></div>
            <div className="grid2"><button className="btn sec" type="button" onClick={() => setBlocked(false)}>انصراف</button><button className="btn" type="submit" disabled={busy || !plateOf(bPlate)}>خبر بده</button></div>
            <span className="lbl">نام و واحد شما به صاحب خودرو گفته نمی‌شود و او هم نمی‌داند پلاکش مال کدام واحد است.</span>
          </form>
        ) : <button className="btn sec" type="button" onClick={() => setBlocked(true)}>پلاک خودرو را بنویسید</button>}
        {data.sent.map((s) => (
          <Row key={s.id} title={<PlateView plate={s.plate} />} sub={ago(s.createdAt)} trailing={<span className={`chip ${s.answer ? 'ok' : s.found ? 'warn' : 'neutral'}`}>{s.answer ? 'در راه است' : s.found ? 'خبر داده شد' : 'به لابی گفته شد'}</span>} />
        ))}
      </Card>
    </>
  );
}

function HoldForm({ data, buildingId, busy, act, onDone }: { data: ParkingMine; buildingId: string; busy: boolean; act: (fn: () => Promise<unknown>, done: string) => Promise<void>; onDone: () => void }) {
  const [unitId, setUnitId] = useState(data.units[0]?.id ?? '');
  const [plus, setPlus] = useState(0);
  const [nowHour] = useState(() => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', hourCycle: 'h23' }).format(new Date())));
  const firstHour = plus === 0 ? Math.min(23, nowHour + 1) : 0;
  const [hour, setHour] = useState(Math.max(firstHour, plus === 0 ? firstHour : 18));
  const [hours, setHours] = useState(3);
  const [name, setName] = useState('');
  const [plate, setPlate] = useState<PlateParts>(emptyPlate);
  const [day, setDay] = useState<GuestSpotDay[] | null>(null);
  useEffect(() => {
    api<GuestSpotDay[]>(`/buildings/${buildingId}/parking/guest?day=${tehranDay(plus)}`).then(setDay).catch(() => setDay([]));
  }, [buildingId, plus]);
  const h = Math.max(hour, firstHour);
  const startsAt = new Date(`${tehranDay(plus)}T${String(h).padStart(2, '0')}:00:00+03:30`);
  const endsAt = new Date(startsAt.getTime() + hours * 3600_000);
  const free = day?.filter((s) => !s.holds.some((x) => new Date(x.startsAt) < endsAt && startsAt < new Date(x.endsAt))).length ?? null;
  const p = plateOf(plate);
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void act(() => api(`/buildings/${buildingId}/parking/holds`, { json: { unitId, startsAt: startsAt.toISOString(), hours, ...(name.trim() ? { guestName: name.trim() } : {}), ...(p ? { plate: p } : {}) } }), 'جای مهمان گرفته شد و لابی خبردار شد.').then(onDone); }}>
      {data.units.length > 1 ? <div className="filters" role="group" aria-label="واحد">{data.units.map((u) => <button key={u.id} type="button" aria-pressed={unitId === u.id} onClick={() => setUnitId(u.id)}>واحد {faDigits(u.number)}</button>)}</div> : null}
      <div className="wk days" role="group" aria-label="روز">{Array.from({ length: data.limits.aheadDays }, (_, i) => <button key={i} type="button" aria-pressed={plus === i} onClick={() => setPlus(i)}>{dayFa(i)}</button>)}</div>
      <div className="grid2">
        <div className="field"><label htmlFor="hh">از ساعت</label><select id="hh" value={h} onChange={(e) => setHour(Number(e.target.value))}>{Array.from({ length: 24 - firstHour }, (_, i) => firstHour + i).map((x) => <option key={x} value={x}>{faDigits(String(x).padStart(2, '0'))}:۰۰</option>)}</select></div>
        <div className="field"><label htmlFor="hs">چند ساعت</label><select id="hs" value={hours} onChange={(e) => setHours(Number(e.target.value))}>{[1, 2, 3, 4, 6, 8, 12, 24].map((x) => <option key={x} value={x}>{faDigits(x)} ساعت</option>)}</select></div>
      </div>
      <span className={`lbl ${free === 0 ? 'crit-t' : ''}`}>{free === null ? '…' : free === 0 ? 'در این ساعت همهٔ جاهای مهمان پر است.' : `${faDigits(free)} از ${faDigits(day!.length)} جای مهمان در این ساعت خالی است.`}</span>
      <div className="field"><label htmlFor="gn">نام مهمان (اختیاری)</label><input id="gn" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
      <div className="field"><span>پلاک مهمان (اختیاری، لابی با آن راهش می‌دهد)</span><PlateInput idPrefix="gp" value={plate} onChange={setPlate} /></div>
      <div className="grid2"><button className="btn sec" type="button" onClick={onDone}>انصراف</button><button className="btn" type="submit" disabled={busy || free === 0}>گرفتن جا</button></div>
    </form>
  );
}

function DeskLookup({ buildingId }: { buildingId: string | null }) {
  const [plate, setPlate] = useState<PlateParts>(emptyPlate);
  const [res, setRes] = useState<PlateLookup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p = plateOf(plate);
  return (
    <Card>
      <span className="lbl cardh">این پلاک مال کیست؟</span>
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (p && buildingId) { setError(null); api<PlateLookup>(`/buildings/${buildingId}/parking/lookup?plate=${encodeURIComponent(p)}`).then(setRes).catch((er) => setError(er.message)); } }}>
        <PlateInput idPrefix="lk" value={plate} onChange={(v) => { setPlate(v); setRes(null); }} />
        <button className="btn" type="submit" disabled={!p}>جست‌وجو</button>
      </form>
      {error ? <ErrorNote message={error} /> : null}
      {res ? (
        res.kind === 'resident' ? <div className="banner ok" role="status">خودروی واحد {faDigits(res.unit)}{res.block ? ` (بلوک ${res.block})` : ''}{res.label ? ` · ${res.label}` : ''}{res.spots.length ? ` · جای ${res.spots.join('، ')}` : ''}</div>
          : res.kind === 'guest' ? <div className="banner ok" role="status">مهمان واحد {faDigits(res.unit)}{res.guestName ? ` · ${res.guestName}` : ''} · جای {res.spot} · {hm(res.startsAt)} تا {hm(res.endsAt)}</div>
            : <div className="banner warn" role="status">این پلاک نه مال ساکنان است و نه مهمانِ ثبت‌شده.</div>
      ) : null}
    </Card>
  );
}

function GuestBoard({ buildingId, tick }: { buildingId: string | null; tick: number }) {
  const [day, setDay] = useState<GuestSpotDay[] | null>(null);
  useEffect(() => {
    if (buildingId) api<GuestSpotDay[]>(`/buildings/${buildingId}/parking/guest?day=${tehranDay(0)}`).then(setDay).catch(() => setDay([]));
  }, [buildingId, tick]);
  return (
    <Card>
      <span className="lbl cardh">جاهای مهمان امروز</span>
      <div className="list">
        {day === null ? <Skeleton h={48} n={2} /> : day.length === 0 ? <Empty text="جای مهمانی تعریف نشده است." /> : day.map((s) => (
          <Row key={s.id} title={`جای ${s.code}${s.level ? ` · طبقهٔ ${faDigits(s.level)}` : ''}`} sub={s.holds.length ? s.holds.map((h) => `${hm(h.startsAt)}–${hm(h.endsAt)} واحد ${faDigits(h.unit ?? '')}${h.guestName ? ` (${h.guestName})` : ''}`).join(' · ') : 'تمام روز خالی'} trailing={s.holds.length ? <span className="chip warn">{faDigits(s.holds.length)} نوبت</span> : <span className="chip ok">خالی</span>} />
        ))}
      </div>
    </Card>
  );
}
