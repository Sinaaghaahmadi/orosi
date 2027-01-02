'use client';
import { useLoad } from '@/components/ServiceHub';
import { Retry } from '@/components/Retry';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, type BookingDetail, type DaySlot, type Facility } from '@/lib/api';
import { AUDIENCE, BOOK_STATUS, DAYS_FA, dayNum, hhmm, hoursSummary, KIND, monthOf, span, tehranDate, weekdayOf } from '@/lib/booking';
import { faDigits, toman } from '@/lib/format';
import { useSession } from '@/lib/session';

/** BK-02 One space: pick a day, pick a session, say how many, agree to the rules. */
export default function SpacePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { buildingId, me } = useSession();
  const [date, setDate] = useState(tehranDate());
  const [pick, setPick] = useState<DaySlot | null>(null);
  const [people, setPeople] = useState(1);
  const [agree, setAgree] = useState(false);
  const [note, setNote] = useState('');
  const [unitPick, setUnit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(false);

  const base = buildingId ? `/buildings/${buildingId}/facilities/${id}` : '';
  const units = useMemo(() => (me?.memberships ?? []).filter((m) => m.building.id === buildingId && m.unit && ['OWNER', 'TENANT', 'PROXY'].includes(m.role)).map((m) => m.unit!).filter((u, i, a) => a.findIndex((x) => x.id === u.id) === i), [me, buildingId]);
  const unitId = unitPick || units[0]?.id || '';

  const { data: f, error: facilityError, refresh } = useLoad<Facility>(base);
  const { data: day, error: dayError, refresh: retryDay } = useLoad<{ date: string; slots: DaySlot[] }>(base ? `${base}/day?date=${date}` : '');

  const days = useMemo(() => (f ? Array.from({ length: Math.min(f.advanceDays + 1, 14) }, (_, i) => tehranDate(i)) : []), [f]);
  const open = (d: string) => !!f?.hours.some((h) => h.day === weekdayOf(d));
  const slots = day?.date === date ? day.slots : null;

  async function book(waitlist = false) {
    if (!pick || !f) return;
    setBusy(true); setError(null);
    try {
      const b = await api<BookingDetail>(`${base}/bookings`, { json: { startAt: pick.startAt, people, waitlist, ...(units.length > 1 ? { unitId } : {}), ...(f.rules ? { acceptRules: f.rulesVersion } : {}), ...(note.trim() ? { note: note.trim() } : {}) } });
      router.push(`/booking/b/${b.id}?new=1`);
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      setFull(msg.includes('صف انتظار'));
      setBusy(false);
    }
  }

  const choose = (s: DaySlot) => { setPick(s); setFull(false); setError(null); setPeople(1); };
  const ready = !!pick && (!f?.rules || agree) && !!unitId;

  return (
    <>
      <TopBar title={f?.name ?? 'تالار'} sub={f ? KIND[f.kind].fa : undefined} back="/booking" />
      <main className="screen">
        {facilityError ? <Retry message={facilityError} retry={refresh} /> : !f ? <Skeleton h={140} n={2} /> : (
          <>
            <Card className="royal">
              <dl className="kv">
                <dt>نوع</dt><dd>{f.mode === 'SHARED' ? `سانس مشترک · ${faDigits(f.capacity)} نفر هم‌زمان` : `اختصاصی برای یک واحد · تا ${faDigits(f.capacity)} نفر`}</dd>
                <dt>ساعت‌ها</dt><dd>{hoursSummary(f.hours).map((h) => <span key={h} style={{ display: 'block' }}>{h}</span>)}</dd>
                <dt>لغو رایگان</dt><dd>تا {faDigits(f.cancelHours)} ساعت پیش از سانس</dd>
                {BigInt(f.feeRial) > 0n ? <><dt>هزینه</dt><dd>{toman(f.feeRial)} تومان</dd></> : null}
                {BigInt(f.depositRial) > 0n ? <><dt>ودیعه</dt><dd>{toman(f.depositRial)} تومان، پس از بازدید برمی‌گردد</dd></> : null}
                {f.maxGuests ? <><dt>مهمان</dt><dd>تا {faDigits(f.maxGuests)} نفر همراه</dd></> : null}
                {f.weeklyCap ? <><dt>سهم هر واحد</dt><dd>{faDigits(f.weeklyCap)} سانس در هفته</dd></> : null}
              </dl>
            </Card>

            <div className="days" role="tablist" aria-label="روز">
              {days.map((d) => (
                <button key={d} type="button" role="tab" aria-selected={d === date} disabled={!open(d)} onClick={() => { setDate(d); setPick(null); }}>
                  <small>{d === days[0] ? 'امروز' : DAYS_FA[weekdayOf(d)]}</small>
                  <b>{dayNum(d)}</b>
                  <small>{monthOf(d)}</small>
                </button>
              ))}
            </div>

            <Card>
              {dayError ? <Retry message={dayError} retry={retryDay} /> : slots === null ? <Skeleton h={56} n={4} /> : slots.length === 0 ? <p className="lbl">این روز سانسی ندارد.</p> : (
                <div className="slots">
                  {slots.map((s) => {
                    const pct = f.mode === 'SHARED' ? Math.min(100, Math.round((100 * s.people) / f.capacity)) : s.bookings ? 100 : 0;
                    const off = s.past || !!s.closed;
                    const on = pick?.startAt === s.startAt;
                    return (
                      <button key={s.startAt} type="button" className={`slot${on ? ' on' : ''}${s.full ? ' full' : ''}`} disabled={off || !!s.mine} aria-pressed={on} onClick={() => choose(s)}>
                        <span className="time">{span(s.startAt, s.endAt)}</span>
                        {s.audience !== 'ALL' ? <span className={`chip ${AUDIENCE[s.audience].tone}`}>{AUDIENCE[s.audience].fa}</span> : null}
                        <span className="cap">
                          {s.closed ? `بسته: ${s.closed}` : s.past ? 'گذشته' : s.mine ? `رزرو شما · ${BOOK_STATUS[s.mine.status].label}` : s.full ? (s.waitlist ? `پر · ${faDigits(s.waitlist)} در صف` : 'پر') : f.mode === 'SHARED' ? `${faDigits(s.left)} جای خالی` : 'آزاد'}
                        </span>
                        {f.mode === 'SHARED' && !off ? <i className="bar" style={{ ['--p' as string]: `${pct}%` }} aria-hidden="true" /> : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>

            {pick ? (
              <Card className="sheet">
                <p className="lbl cardh">{DAYS_FA[weekdayOf(date)]} {dayNum(date)} {monthOf(date)}، {hhmm(pick.startAt)}</p>
                {units.length > 1 ? (
                  <label className="field"><span>برای واحد</span>
                    <select value={unitId} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u.id} value={u.id}>واحد {faDigits(u.number)}</option>)}</select>
                  </label>
                ) : null}
                <div className="stepper-row">
                  <span>چند نفر؟ {f.maxGuests ? <small className="lbl">(خودتان و تا {faDigits(f.maxGuests)} مهمان)</small> : null}</span>
                  <div className="stepper">
                    <button type="button" aria-label="کمتر" disabled={people <= 1} onClick={() => setPeople(people - 1)}>−</button>
                    <b>{faDigits(people)}</b>
                    <button type="button" aria-label="بیشتر" disabled={people >= Math.min(1 + f.maxGuests, f.capacity)} onClick={() => setPeople(people + 1)}>+</button>
                  </div>
                </div>
                {f.mode === 'EXCLUSIVE' ? <label className="field"><span>مناسبت (اختیاری)</span><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: جشن تولد" /></label> : null}
                {f.rules ? (
                  <details className="rules" open>
                    <summary>قوانین {f.name}</summary>
                    <ul>{f.rules.split('\n').filter(Boolean).map((r) => <li key={r}>{r}</li>)}</ul>
                    <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> خواندم و می‌پذیرم</label>
                  </details>
                ) : null}
                {BigInt(f.feeRial) > 0n || BigInt(f.depositRial) > 0n ? (
                  <p className="lbl">{BigInt(f.feeRial) > 0n ? `هزینه ${toman(f.feeRial)} تومان` : ''}{BigInt(f.feeRial) > 0n && BigInt(f.depositRial) > 0n ? ' و ' : ''}{BigInt(f.depositRial) > 0n ? `ودیعهٔ ${toman(f.depositRial)} تومان` : ''} را به مدیر ساختمان می‌پردازید.</p>
                ) : null}
                {error ? <ErrorNote message={error} /> : null}
                {pick.full || full ? (
                  <button className="btn" type="button" disabled={!ready || busy} onClick={() => void book(true)}>{busy ? 'در حال ثبت…' : 'در صف انتظار بمانم'}</button>
                ) : (
                  <button className="btn" type="button" disabled={!ready || busy} onClick={() => void book()}>{busy ? 'در حال ثبت…' : f.needsApproval ? 'درخواست رزرو' : 'رزرو قطعی'}</button>
                )}
              </Card>
            ) : error ? <ErrorNote message={error} /> : null}
          </>
        )}
      </main>
    </>
  );
}
