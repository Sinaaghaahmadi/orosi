'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { closesFa, PollBars, pollAudienceFa } from '@/components/Polls';
import { TopBar } from '@/components/Shell';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Poll } from '@/lib/api';
import { faDigits, pctFa } from '@/lib/format';
import { useSession } from '@/lib/session';

/** PL-02 One poll: the question, a final vote per unit, then turnout, quorum and the result. */
export default function PollPage() {
  const { id } = useParams<{ id: string }>();
  const { buildingId } = useSession();
  const [p, setP] = useState<Poll | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [unitPick, setUnitPick] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const base = buildingId ? `/buildings/${buildingId}/polls/${id}` : '';
  const load = useCallback(() => { if (base) api<Poll>(base).then(setP).catch((e) => setError(e.message)); }, [base]);
  useEffect(load, [load]);

  const act = (path: string, json: unknown, msg: string) => {
    setBusy(true); setError(null); setOk(null);
    api(`${base}/${path}`, { json }).then(() => { setOk(msg); setPick(null); setSure(false); load(); }).catch((e) => setError(e.message)).finally(() => setBusy(false));
  };

  if (!p) return <><TopBar title="رأی‌گیری" back="/polls" /><main className="screen">{error ? <ErrorNote message={error} /> : <Skeleton h={160} n={2} />}</main></>;
  const toVote = p.mine.filter((m) => m.choice === null);
  const unitId = unitPick || toVote[0]?.unitId || '';
  const myChoice = p.mine.find((m) => m.choice !== null)?.choice ?? null;
  const t = p.tally;

  return (
    <>
      <TopBar title={`رأی‌گیری #${faDigits(p.number)}`} sub={pollAudienceFa(p)} back="/polls" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        <Card className="royal">
          <h2 className="poll-q">{p.title}</h2>
          {p.body ? <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{p.body}</p> : null}
          <div className="tags poll-tags">
            <i>{closesFa(p)}</i>
            <i>{p.weight === 'AREA' ? 'وزن رأی به اندازهٔ متراژ' : 'هر واحد یک رأی'}</i>
            {p.quorumPct ? <i>حد نصاب <bdi>{pctFa(p.quorumPct)}٪</bdi></i> : null}
            <i>{p.by ?? ''}</i>
          </div>
        </Card>

        {p.can.vote ? (
          <Card>
            <p className="lbl cardh">رأی شما</p>
            {toVote.length > 1 ? <div className="filters" role="group" aria-label="واحد">{toVote.map((m) => <button key={m.unitId} type="button" aria-pressed={m.unitId === unitId} onClick={() => setUnitPick(m.unitId)}>واحد {faDigits(m.number)}</button>)}</div> : null}
            <div className="choices" role="radiogroup" aria-label="گزینه‌ها">
              {p.options.map((o, i) => <button key={i} type="button" role="radio" aria-checked={pick === i} onClick={() => { setPick(i); setSure(false); }}><span className="dot" aria-hidden="true" />{o}</button>)}
            </div>
            {pick !== null && !sure ? <button className="btn" type="button" onClick={() => setSure(true)}>ثبت رأی: «{p.options[pick]}»</button> : null}
            {pick !== null && sure ? (
              <div className="banner warn">
                <b>رأی بعد از ثبت عوض نمی‌شود.</b>
                <span>برای واحد {faDigits(p.mine.find((m) => m.unitId === unitId)?.number ?? '')} گزینهٔ «{p.options[pick]}» ثبت شود؟</span>
                <div className="grid2"><button className="btn sec" type="button" onClick={() => setSure(false)}>نه، برگرد</button><button className="btn" type="button" disabled={busy} onClick={() => act('vote', { choice: pick, unitId }, 'رأی شما ثبت شد.')}>بله، ثبت کن</button></div>
              </div>
            ) : null}
          </Card>
        ) : myChoice !== null && !t ? (
          <Card><p style={{ margin: 0 }}>رأی شما «{p.options[myChoice]}» ثبت شده است. نتیجه بعد از پایان رأی‌گیری اعلام می‌شود.</p></Card>
        ) : null}

        {t ? (
          <Card>
            <div className="head-row"><p className="lbl cardh">{p.open ? 'تا این لحظه' : 'نتیجه'}</p>{!p.open ? <span className={`chip ${t.quorumMet ? 'ok' : 'warn'}`}>{t.quorumMet ? (t.leader === null ? 'مساوی' : `«${p.options[t.leader]}»`) : 'به حد نصاب نرسید'}</span> : null}</div>
            <PollBars p={p} mineChoice={myChoice} />
            <div className="turnout">
              <div className="bt" aria-hidden="true"><i style={{ inlineSize: `${t.turnoutPct}%` }} />{p.quorumPct ? <b style={{ insetInlineStart: `${p.quorumPct}%` }} /> : null}</div>
              <small>مشارکت <bdi>{pctFa(t.turnoutPct)}٪</bdi> · {faDigits(t.voted)} از {faDigits(t.eligible)} واحد{p.quorumPct ? <> · حد نصاب <bdi>{pctFa(p.quorumPct)}٪</bdi></> : null}</small>
            </div>
          </Card>
        ) : null}

        {p.can.manage ? (
          <Card>
            <p className="lbl cardh">مدیریت</p>
            {p.waiting?.length ? <p className="lbl" style={{ margin: 0 }}>هنوز رأی نداده‌اند: {p.waiting.slice(0, 30).map((n) => faDigits(n)).join('، ')}{p.waiting.length > 30 ? ` و ${faDigits(p.waiting.length - 30)} واحد دیگر` : ''}</p> : <p className="lbl" style={{ margin: 0 }}>همهٔ واحدها رأی داده‌اند.</p>}
            <div className="grid2">
              <button className="btn sec" type="button" disabled={busy || !p.waiting?.length} onClick={() => act('remind', {}, 'به واحدهایی که رأی نداده‌اند یادآوری شد.')}>یادآوری به بقیه</button>
              <button className="btn crit" type="button" disabled={busy} onClick={() => act('close', {}, 'رأی‌گیری بسته شد و نتیجه برای همه فرستاده شد.')}>پایان رأی‌گیری</button>
            </div>
          </Card>
        ) : null}
      </main>
    </>
  );
}
