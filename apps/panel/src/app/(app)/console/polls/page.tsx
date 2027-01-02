'use client';
import { Retry } from '@/components/Retry';
import { useLoad } from '@/components/ServiceHub';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, ErrorNote } from '@/components/ui';
import { api, type NoticeAudience, type Poll } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { tehranDay } from '@/lib/lobby';
import { useSession } from '@/lib/session';

/** PL-03 A new poll: the question, options, who votes, how votes weigh, quorum and the closing day. */
export default function NewPollPage() {
  const { buildingId } = useSession();
  return <StaffGate roles={['MANAGER', 'BOARD']} title="رأی‌گیری تازه" back="/polls"><NewPoll key={buildingId} /></StaffGate>;
}

function NewPoll() {
  const router = useRouter();
  const { buildingId, me } = useSession();
  const building = me?.memberships.find(m => m.building.id === buildingId)?.building;
  const desk = useLoad<{ blocks: string[] }>(buildingId ? `/buildings/${buildingId}/lobby/desk` : '');
  const allBlocks = desk.data?.blocks ?? [];
  const [everyone, setEveryone] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<'yesno' | 'choice'>('yesno');
  const [options, setOptions] = useState(['', '']);
  const [voters, setVoters] = useState<'OWNERS' | 'RESIDENTS'>('OWNERS');
  const [weight, setWeight] = useState<'UNIT' | 'AREA'>('UNIT');
  const [blocks, setBlocks] = useState<string[]>([]);

  const [quorum, setQuorum] = useState(50);
  const [days, setDays] = useState(7);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audienceReady = !!building && !!desk.data && (everyone || (blocks.length > 0 && blocks.every(b => allBlocks.includes(b))));
  const opts = options.map((o) => o.trim()).filter(Boolean);
  const okOpts = kind === 'yesno' || (opts.length >= 2 && new Set(opts).size === opts.length);
  const submit = () => {
    if (!audienceReady || busy) return;
    setBusy(true); setError(null);
    const audience: NoticeAudience = blocks.length ? { blocks } : { all: true };
    // closes at 22:00 Tehran on the chosen day
    const closesAt = new Date(`${tehranDay(days)}T22:00:00+03:30`).toISOString();
    api<Poll>(`/buildings/${buildingId}/polls`, { json: { title: title.trim(), ...(body.trim() ? { body: body.trim() } : {}), ...(kind === 'choice' ? { options: opts } : {}), voters, weight, audience, quorumPct: quorum, liveResults: live, closesAt } })
      .then((p) => router.push(`/polls/${p.id}`))
      .catch((e) => { setError(e.message); setBusy(false); });
  };

  return (
    <>
      <TopBar title="رأی‌گیری تازه" back="/polls" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        <Card>
          <form className="form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="field"><label htmlFor="pt">پرسش</label><input id="pt" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="مثلاً درِ پارکینگ برقی شود؟" /></div>
            <div className="field"><label htmlFor="pb">توضیح (هزینه، پیش‌فاکتور، پیامدها)</label><textarea id="pb" rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={3000} /></div>
            <div className="filters" role="group" aria-label="نوع">
              <button type="button" aria-pressed={kind === 'yesno'} onClick={() => setKind('yesno')}>موافقم / مخالفم</button>
              <button type="button" aria-pressed={kind === 'choice'} onClick={() => setKind('choice')}>چند گزینه</button>
            </div>
            {kind === 'choice' ? (
              <div className="field"><span>گزینه‌ها (۲ تا ۶)</span>
                {options.map((o, i) => <input key={i} aria-label={`گزینهٔ ${faDigits(i + 1)}`} value={o} maxLength={80} placeholder={`گزینهٔ ${faDigits(i + 1)}`} onChange={(e) => setOptions((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />)}
                {options.length < 6 ? <button type="button" className="link" onClick={() => setOptions((x) => [...x, ''])}>+ گزینهٔ دیگر</button> : null}
              </div>
            ) : null}
            <div className="field"><span>چه کسی رأی می‌دهد</span>
              <div className="filters" role="group" aria-label="رأی‌دهنده">
                <button type="button" aria-pressed={voters === 'OWNERS'} onClick={() => setVoters('OWNERS')}>مالکان</button>
                <button type="button" aria-pressed={voters === 'RESIDENTS'} onClick={() => setVoters('RESIDENTS')}>ساکنان (مستأجر اگر هست)</button>
              </div>
            </div>
            {desk.error ? <Retry message={desk.error} retry={desk.refresh} /> : !desk.data ? <p role="status">در حال دریافت بلوک‌ها…</p> : (
              <button type="button" className="btn sec" aria-pressed={everyone} onClick={() => { setEveryone(!everyone); setBlocks([]); }}>
                {everyone ? '✓ تمام ساختمان' : 'انتخاب تمام ساختمان'}
              </button>
            )}
            {allBlocks.length ? (
              <div className="field"><span>یا بلوک‌های مشخص را انتخاب کنید</span>
                <div className="wk wide" role="group" aria-label="بلوک">{allBlocks.map((b) => <button key={b} type="button" aria-pressed={blocks.includes(b)} onClick={() => { setEveryone(false); setBlocks((x) => (x.includes(b) ? x.filter((y) => y !== b) : [...x, b])); }}>بلوک {b}</button>)}</div>
              </div>
            ) : null}
            <div className="field"><span>وزن رأی</span>
              <div className="filters" role="group" aria-label="وزن">
                <button type="button" aria-pressed={weight === 'UNIT'} onClick={() => setWeight('UNIT')}>هر واحد یک رأی</button>
                <button type="button" aria-pressed={weight === 'AREA'} onClick={() => setWeight('AREA')}>به نسبت متراژ</button>
              </div>
            </div>
            <div className="grid2">
              <div className="field num"><label htmlFor="q">حد نصاب مشارکت (٪)</label><input id="q" type="number" min={0} max={100} value={quorum} onChange={(e) => setQuorum(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} /></div>
              <div className="field num"><label htmlFor="d">مهلت (روز)</label><input id="d" type="number" min={1} max={59} value={days} onChange={(e) => setDays(Math.max(1, Math.min(59, Number(e.target.value) || 1)))} /></div>
            </div>
            <label className="check"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> هر کس رأی داد، نتیجهٔ لحظه‌ای را ببیند</label>
            <p className="lbl" style={{ margin: 0 }}>رأی‌گیری ساعت ۲۲ روز آخر خودکار بسته می‌شود و نتیجه برای همهٔ رأی‌دهندگان می‌رود.</p>
            <p role="status">{audienceReady ? `مخاطبان در ${building?.name} · ${voters === 'OWNERS' ? 'مالکان' : 'ساکنان'} · ${everyone ? 'تمام ساختمان' : 'بلوک‌های ' + blocks.join('، ')}` : 'برای انتشار، مخاطبان را مشخص کنید.'}</p>
            <button className="btn" type="submit" disabled={!audienceReady || busy || title.trim().length < 5 || !okOpts}>شروع رأی‌گیری و خبر به رأی‌دهندگان</button>
          </form>
        </Card>
      </main>
    </>
  );
}
