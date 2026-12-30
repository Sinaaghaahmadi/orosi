'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { RequestRow } from '@/components/Requests';
import { TopBar } from '@/components/Shell';
import { Card, ErrorNote } from '@/components/ui';
import { api, ApiError, type RequestKind, type RequestPriority, type ServiceRequest } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { CATEGORIES, KIND_FA, PRIORITY_FA, shrinkPhoto } from '@/lib/requests';
import { useSession } from '@/lib/session';

const PLACES = ['لابی', 'آسانسور', 'راه‌پله', 'پارکینگ', 'استخر', 'باشگاه', 'حیاط', 'بام', 'موتورخانه'];
type Photo = { mime: string; dataBase64: string; preview: string };

/** RS-02 New request: what, where, how urgent, a photo. A common-area problem already reported is offered to follow. */
export default function NewRequestPage() {
  const { me, buildingId } = useSession();
  if (!me || !buildingId) return null;
  const draftKey = 'orosi:request:' + me.id + ':' + buildingId;
  return <RequestForm key={draftKey} draftKey={draftKey} />;
}

function RequestForm({draftKey}: {draftKey: string}) {
  const router = useRouter();
  const [draft] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (saved && Date.now() - saved.at < 86400000 && typeof saved.title === 'string' && typeof saved.body === 'string') {
        return { title: saved.title as string, body: saved.body as string };
      }
    } catch { /* Storage may be disabled. */ }
    return null;
  });
  const discard = () => { try { sessionStorage.removeItem(draftKey); } catch { /* storage disabled */ } };
  const { buildingId, me, isStaff } = useSession();
  const units = useMemo(() => (me?.memberships ?? []).filter((m) => m.building.id === buildingId && m.unit).map((m) => m.unit!).filter((u, i, a) => a.findIndex((x) => x.id === u.id) === i), [me, buildingId]);

  const [kind, setKind] = useState<RequestKind>('REPAIR');
  const [category, setCategory] = useState('');
  // `me` arrives after the first render, so the defaults follow it until the person picks.
  const [scopePick, setScope] = useState<'UNIT' | 'COMMON' | null>(null);
  const [unitPick, setUnitId] = useState('');
  const scope = scopePick ?? (units.length ? 'UNIT' : 'COMMON');
  const unitId = unitPick || (units[0]?.id ?? '');
  const [location, setLocation] = useState('');
  const [title, setTitle] = useState(draft?.title ?? '');
  const [body, setBody] = useState(draft?.body ?? '');
  useEffect(() => {
    try {
      if (title || body) sessionStorage.setItem(draftKey, JSON.stringify({title, body, at: Date.now()}));
      else sessionStorage.removeItem(draftKey);
    } catch { /* private browsing */ }
  }, [draftKey, title, body]);
  const [priority, setPriority] = useState<RequestPriority>('NORMAL');
  const [entry, setEntry] = useState(false);
  const [visit, setVisit] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [dup, setDup] = useState<ServiceRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = !!category && title.trim().length >= 3 && (scope === 'COMMON' ? location.trim().length >= 2 : !!unitId || isStaff);

  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    for (const f of [...files].slice(0, 4 - photos.length)) {
      try {
        const p = await shrinkPhoto(f);
        setPhotos((ps) => (ps.length < 4 ? [...ps, p] : ps));
      } catch (e) { setError(e instanceof Error ? e.message : 'عکس خوانده نشد'); }
    }
  };

  const submit = async (force = false) => {
    if (!buildingId) return;
    setBusy(true); setError(null);
    try {
      const res = await api<{ request?: ServiceRequest; duplicateOf?: ServiceRequest }>(`/buildings/${buildingId}/requests`, {
        json: {
          kind, category, scope, title: title.trim(),
          ...(body.trim() ? { body: body.trim() } : {}),
          ...(scope === 'UNIT' ? { unitId, entryAllowed: entry, ...(visit.trim() ? { visitWindow: visit.trim() } : {}) } : { location: location.trim() }),
          priority, force,
        },
      });
      if (res.duplicateOf) { setDup(res.duplicateOf); return; }
      const r = res.request!;
      discard();
      for (const p of photos) await api(`/buildings/${buildingId}/requests/${r.id}/photos`, { json: { mime: p.mime, dataBase64: p.dataBase64 } });
      router.replace(`/requests/${r.id}?new=1`);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  const follow = async () => {
    if (!buildingId || !dup) return;
    setBusy(true);
    try { await api(`/buildings/${buildingId}/requests/${dup.id}/follow`, { method: 'POST' }); discard(); router.replace(`/requests/${dup.id}`); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); setBusy(false); }
  };

  return (
    <>
      <TopBar title="درخواست تازه" back="/requests" />
      <main className="screen">
        {draft && (title || body) && <div className="banner" role="status">عنوان و توضیح قبلی بازیابی شد. دسته، واحد، عکس‌ها و اجازهٔ ورود را دوباره بررسی کنید.
          <button type="button" className="btn sec" onClick={() => { discard(); setTitle(''); setBody(''); }}>پاک کردن متن</button></div>}
        {error ? <ErrorNote message={error} /> : null}

        {dup ? (
          <Card className="royal">
            <span className="lbl cardh">همین مشکل گزارش شده است</span>
            <p className="lbl" style={{ margin: 0 }}>یکی از همسایه‌ها همین را در «{dup.location}» گزارش کرده و در دست رسیدگی است. اگر دنبالش کنید، هر خبری از آن به شما هم می‌رسد و مدیر می‌بیند چند واحد گرفتارش هستند.</p>
            <div className="list"><RequestRow r={dup} href={`/requests/${dup.id}`} /></div>
            <button className="btn" type="button" disabled={busy} onClick={() => void follow()}>من هم همین مشکل را دارم</button>
            <button className="btn sec" type="button" disabled={busy} onClick={() => { setDup(null); void submit(true); }}>مشکل من فرق دارد، جدا ثبت شود</button>
          </Card>
        ) : null}

        <Card className="form">
          <span className="lbl cardh">چه شده؟</span>
          <div className="seg" role="group" aria-label="نوع درخواست">
            {(Object.keys(KIND_FA) as RequestKind[]).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setCategory(''); }}>{KIND_FA[k]}</button>
            ))}
          </div>
          <div className="filters" role="group" aria-label="دسته">
            {CATEGORIES[kind].map((c) => <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.fa}</button>)}
          </div>
          <div className="field">
            <label htmlFor="t">در یک جمله</label>
            <input id="t" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'CLEANING' ? 'مثلاً: کف پارکینگ روغنی است' : 'مثلاً: شیر آب آشپزخانه چکه می‌کند'} />
          </div>
          <div className="field">
            <label htmlFor="b">توضیح بیشتر (اختیاری)</label>
            <textarea id="b" value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} placeholder="از کی شروع شده؟ چیزی که کمک کند زودتر درست شود." />
          </div>
        </Card>

        <Card className="form">
          <span className="lbl cardh">کجا؟</span>
          <div className="seg" role="group" aria-label="محل">
            <button type="button" aria-pressed={scope === 'UNIT'} disabled={!units.length && !isStaff} onClick={() => setScope('UNIT')}>داخل واحد</button>
            <button type="button" aria-pressed={scope === 'COMMON'} onClick={() => setScope('COMMON')}>مشاعات</button>
          </div>
          {scope === 'UNIT' ? (
            <>
              {units.length > 1 ? (
                <div className="field">
                  <label htmlFor="u">کدام واحد</label>
                  <select id="u" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                    {units.map((u) => <option key={u.id} value={u.id}>واحد {faDigits(u.number)}</option>)}
                  </select>
                </div>
              ) : units[0] ? <span className="lbl">واحد {faDigits(units[0].number)}</span> : null}
              <label className="check"><input type="checkbox" checked={entry} onChange={(e) => setEntry(e.target.checked)} /> اگر خانه نبودم، کارکنان ساختمان می‌توانند وارد شوند</label>
              <div className="field">
                <label htmlFor="v">زمان مناسب برای بازدید (اختیاری)</label>
                <input id="v" value={visit} maxLength={120} onChange={(e) => setVisit(e.target.value)} placeholder="مثلاً: روزهای زوج بعد از ساعت ۵" />
              </div>
            </>
          ) : (
            <>
              <div className="filters" role="group" aria-label="جاهای پرتکرار">
                {PLACES.map((p) => <button key={p} type="button" aria-pressed={location === p} onClick={() => setLocation(p)}>{p}</button>)}
              </div>
              <div className="field">
                <label htmlFor="l">جای دقیق</label>
                <input id="l" value={location} maxLength={80} onChange={(e) => setLocation(e.target.value)} placeholder="مثلاً: پارکینگ طبقهٔ ۱-، کنار ستون ۸" />
              </div>
              <span className="lbl">گزارش مشاعات را همهٔ ساکنان می‌بینند، بی‌نام شما.</span>
            </>
          )}
        </Card>

        <Card className="form">
          <span className="lbl cardh">چقدر فوری است؟</span>
          <div className="prio" role="radiogroup" aria-label="اولویت">
            {(Object.keys(PRIORITY_FA) as RequestPriority[]).map((p) => (
              <button key={p} type="button" role="radio" aria-checked={priority === p} className={`${PRIORITY_FA[p].tone}${priority === p ? ' on' : ''}`} onClick={() => setPriority(p)}>
                <b>{PRIORITY_FA[p].label}</b>
                <small>{PRIORITY_FA[p].hint}</small>
              </button>
            ))}
          </div>
          {priority === 'URGENT' ? <span className="lbl">فوری برای خطر یا خسارت است: نشت آب، قطعی برق، گیر کردن آسانسور. مدیر ساختمان ممکن است اولویت را تغییر دهد.</span> : null}
        </Card>

        <Card className="form">
          <span className="lbl cardh">عکس (تا ۴ تا)</span>
          <div className="thumbs">
            {photos.map((p, i) => (
              <figure key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt={`عکس ${faDigits(i + 1)}`} />
                <button type="button" aria-label="حذف عکس" onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))}>×</button>
              </figure>
            ))}
            {photos.length < 4 ? (
              <label className="add">
                <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
                <span>+ عکس</span>
              </label>
            ) : null}
          </div>
        </Card>

        <button className="btn" type="button" disabled={!valid || busy} onClick={() => void submit()}>{busy ? 'در حال ثبت…' : 'ثبت و گرفتن شمارهٔ پیگیری'}</button>
      </main>
    </>
  );
}
