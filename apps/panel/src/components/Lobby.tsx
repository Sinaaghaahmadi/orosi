'use client';
import { useState } from 'react';
import { api, type Parcel, type Visit } from '@/lib/api';
import { ANSWER_FA, ago, clock, unitFa, VISIT_STATUS } from '@/lib/lobby';
import { faDigits } from '@/lib/format';
import { useSession } from '@/lib/session';

export function VisitChip({ v }: { v: Visit }) {
  const s = VISIT_STATUS[v.status];
  return <span className={`chip ${s.tone}`}>{v.status === 'ASKING' && v.answer === 'WAIT' ? 'واحد گفت صبر کنند' : s.label}</span>;
}

/** A visitor waiting downstairs, answered with one tap. The desk sees the answer at once. */
export function VisitAsk({ v, onDone }: { v: Visit; onDone: () => void }) {
  const { buildingId } = useSession();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const answer = (a: keyof typeof ANSWER_FA) => {
    setBusy(true);
    setError(null);
    api(`/buildings/${buildingId}/lobby/visits/${v.id}/answer`, { json: { answer: a, ...(note.trim() ? { note: note.trim() } : {}) } })
      .then(onDone)
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <section className="card ask" id={`visit-${v.id}`} aria-live="polite">
      <div className="ask-h">
        <span className="ring" aria-hidden="true" />
        <div className="grow">
          <b>{v.kindFa} در لابی منتظر شماست</b>
          <small>{v.name}{v.note ? ` · ${v.note}` : ''} · {v.askedAt ? ago(v.askedAt) : ''}</small>
        </div>
      </div>
      {v.answer === 'WAIT' ? <p className="lbl" style={{ margin: 0 }}>به لابی گفتید صبر کنند. حالا چه بگوییم؟</p> : null}
      <div className="field"><input aria-label="پیام کوتاه به لابی" placeholder="پیام کوتاه به لابی (اختیاری)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></div>
      <div className="ask-b">
        <button type="button" className="btn" disabled={busy} onClick={() => answer('ADMIT')}>{ANSWER_FA.ADMIT}</button>
        {v.answer !== 'WAIT' ? <button type="button" className="btn sec" disabled={busy} onClick={() => answer('WAIT')}>{ANSWER_FA.WAIT}</button> : null}
        <button type="button" className="btn sec crit-t" disabled={busy} onClick={() => answer('DECLINE')}>{ANSWER_FA.DECLINE}</button>
      </div>
      {error ? <p className="lbl" role="alert" style={{ color: 'var(--crit)', margin: 0 }}>{error}</p> : null}
    </section>
  );
}

/** A package as a shelf ticket: unit, what it is, where it sits, how long it has waited. */
export function ParcelRow({ p, trailing, desk = false }: { p: Parcel; trailing?: React.ReactNode; desk?: boolean }) {
  // the server sends one reminder once a package has waited too long; that is what makes it «old» here
  const old = !!p.remindedAt && p.status === 'WAITING';
  return (
    <div className="row parcel">
      <span className={`req-k nt pkg ${p.perishable ? 'cold' : ''}`} aria-hidden="true">{p.perishable ? 'سر' : 'بس'}</span>
      <div className="grow">
        <span className="t">{desk ? unitFa(p.unit) : [p.carrier, p.description].filter(Boolean).join(' · ') || 'مرسوله'}</span>
        <small>
          {desk ? [p.carrier, p.description].filter(Boolean).join(' · ') || 'مرسوله' : null}
          {p.shelf ? `${desk ? ' · ' : ''}قفسهٔ ${p.shelf}` : null}
        </small>
        <small className={old || p.perishable ? 'when late' : 'when'}>#{faDigits(p.number)} · رسید {ago(p.createdAt)}{p.perishable ? ' · فاسدشدنی' : ''}{p.status === 'PICKED_UP' && p.pickedUpAt ? ` · تحویل ${p.pickedUpBy ?? ''} ${clock(p.pickedUpAt)}` : ''}</small>
        {desk && p.deskNote?.text ? <small className="dn">یادداشت واحد: {p.deskNote.text}</small> : null}
      </div>
      {trailing ? <div className="trail">{trailing}</div> : null}
    </div>
  );
}
