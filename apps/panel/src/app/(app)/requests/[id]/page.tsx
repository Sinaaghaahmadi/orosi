'use client';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ReqStatus, Stars, Steps } from '@/components/Requests';
import { TopBar } from '@/components/Shell';
import { Amount, Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, ApiError, apiUrl, type Assignee, type RequestDetail, type RequestPriority, type RequestStatus } from '@/lib/api';
import { faDigits, jalaliDateTime, toman } from '@/lib/format';
import { tomanToRial } from '@/lib/input';
import { categoryFa, dueIn, KIND_FA, PRIORITY_FA, REQ_STATUS, shrinkPhoto } from '@/lib/requests';
import { useSession } from '@/lib/session';

const EVENT_FA: Record<string, string> = {
  created: 'ثبت شد', status: 'وضعیت', assign: 'ارجاع شد', priority: 'اولویت تغییر کرد', note: 'پیام', follow: 'یک واحد دیگر هم گزارش داد',
  rate: 'تأیید و امتیاز', reopen: 'دوباره باز شد', cost: 'هزینه ثبت شد', photo: 'عکس اضافه شد', 'auto-close': 'خودکار بسته شد',
};

/** RS-03 One request: where it stands, who is on it, its whole timeline, and what the viewer can do next. */
export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const fresh = useSearchParams().get('new') === '1';
  const { buildingId, isStaff, worker } = useSession();
  const [r, setR] = useState<RequestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(fresh ? 'ثبت شد. هر قدم را همین‌جا می‌بینید و پیامک هم می‌گیرید.' : null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'' | 'assign' | 'cancel' | 'confirm' | 'reopen' | 'cost'>('');
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);
  const [rating, setRating] = useState(5);
  const [people, setPeople] = useState<Assignee[] | null>(null);
  const [assignee, setAssignee] = useState('');
  const [contractor, setContractor] = useState('');
  const [cphone, setCphone] = useState('');
  const [cost, setCost] = useState('');

  const base = buildingId ? `/buildings/${buildingId}/requests/${id}` : '';
  const load = useCallback(() => { if (base) api<RequestDetail>(base).then(setR).catch((e) => setError(e.message)); }, [base]);
  useEffect(load, [load]);
  useEffect(() => {
    if (panel === 'assign' && !people && buildingId) api<Assignee[]>(`/buildings/${buildingId}/requests/assignees`).then(setPeople).catch(() => setPeople([]));
  }, [panel, people, buildingId]);

  const act = async (path: string, json: unknown, done: string) => {
    setBusy(true); setError(null); setOk(null);
    try { setR(await api<RequestDetail>(`${base}${path}`, { json })); setOk(done); setPanel(''); setText(''); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };
  const move = (to: RequestStatus, note?: string) => act('/move', { to, ...(note ? { note } : {}) }, `وضعیت: ${REQ_STATUS[to].label}`);

  const addPhoto = async (files: FileList | null) => {
    if (!files?.[0]) return;
    setBusy(true); setError(null);
    try { const p = await shrinkPhoto(files[0]); await api(`${base}/photos`, { json: { mime: p.mime, dataBase64: p.dataBase64 } }); load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  if (!r) return <><TopBar title="درخواست" back="/requests" /><main className="screen">{error ? <ErrorNote message={error} /> : <><Skeleton h={160} /><Skeleton h={220} /></>}</main></>;

  const open = r.status === 'RECEIVED' || r.status === 'REVIEWING' || r.status === 'ASSIGNED';
  const where = r.scope === 'COMMON' ? r.location : r.unit ? `واحد ${faDigits(r.unit.number)}` : 'داخل واحد';
  const costRial = tomanToRial(cost, { allowZero: true });
  const canTalk = isStaff || r.mine || r.followed || r.scope === 'UNIT';

  return (
    <>
      <TopBar title={`درخواست #${faDigits(r.number)}`} sub={`${KIND_FA[r.kind]} · ${categoryFa(r.kind, r.category).fa}`} back={isStaff || worker ? '/console/requests' : '/requests'} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}

        <Card className="royal">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start' }}>
            <span className="lbl cardh">{r.title}</span>
            <ReqStatus status={r.status} />
          </div>
          <Steps status={r.status} />
          {open ? <span className={`due ${r.overdue ? 'late' : ''}`}>{r.overdue ? 'از مهلت گذشته: ' : 'مهلت رسیدگی: '}{dueIn(r.dueAt)}</span> : null}
          {r.body ? <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.body}</p> : null}
          <dl className="kv">
            <dt>کجا</dt><dd>{where}</dd>
            <dt>اولویت</dt><dd><span className={`chip ${PRIORITY_FA[r.priority].tone}`}>{PRIORITY_FA[r.priority].label}</span></dd>
            <dt>ثبت</dt><dd>{jalaliDateTime(r.createdAt)}{r.requester ? ` · ${r.requester.displayName ?? ''}` : ''}</dd>
            {r.assignee || r.contractor ? <><dt>مسئول</dt><dd>{[r.assignee?.displayName, r.contractor].filter(Boolean).join(' · ')}{r.contractorPhone ? <> · <a href={`tel:${r.contractorPhone}`} dir="ltr">{faDigits(r.contractorPhone)}</a></> : null}</dd></> : null}
            {r.followers > 0 ? <><dt>گزارش‌دهندگان</dt><dd>{faDigits(r.followers + 1)} واحد</dd></> : null}
            {r.scope === 'UNIT' && (r.entryAllowed || r.visitWindow) ? <><dt>بازدید</dt><dd>{[r.entryAllowed ? 'ورود در نبود ساکن مجاز' : null, r.visitWindow].filter(Boolean).join(' · ')}</dd></> : null}
            {r.costRial ? <><dt>هزینه</dt><dd><Amount rial={r.costRial} size="table" /></dd></> : null}
            {r.plan ? <><dt>برنامهٔ دوره‌ای</dt><dd>{r.plan.title}</dd></> : null}
            {r.rating ? <><dt>امتیاز ساکن</dt><dd><Stars value={r.rating} /></dd></> : null}
          </dl>
        </Card>

        {r.photos.length || open ? (
          <Card>
            <span className="lbl cardh">عکس‌ها</span>
            <div className="thumbs">
              {r.photos.map((p, i) => (
                <a key={p.id} href={apiUrl(`/buildings/${buildingId}/requests/${r.id}/photos/${p.id}`)} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={apiUrl(`/buildings/${buildingId}/requests/${r.id}/photos/${p.id}`)} alt={`عکس ${faDigits(i + 1)}`} loading="lazy" />
                </a>
              ))}
              {open && r.photos.length < 4 && (isStaff || r.mine || r.scope === 'UNIT') ? (
                <label className="add"><input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(e) => { void addPhoto(e.target.files); e.target.value = ''; }} /><span>+ عکس</span></label>
              ) : null}
            </div>
          </Card>
        ) : null}

        {/* the requester's side */}
        {r.can.confirm || r.can.reopen || r.can.follow || r.can.withdraw ? (
          <Card className="form">
            {r.can.confirm ? (
              panel === 'confirm' ? (
                <>
                  <span className="lbl cardh">کار چطور انجام شد؟</span>
                  <Stars value={rating} onPick={setRating} />
                  <div className="field"><label htmlFor="fb">نظر شما (اختیاری)</label><textarea id="fb" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} /></div>
                  <div className="grid2"><button className="btn sec" type="button" onClick={() => setPanel('')}>انصراف</button><button className="btn" type="button" disabled={busy} onClick={() => void act('/close', { rating, ...(text.trim() ? { feedback: text.trim() } : {}) }, 'ممنون. درخواست بسته شد.')}>تأیید و بستن</button></div>
                </>
              ) : (
                <>
                  <span className="lbl cardh">کار انجام شده است</span>
                  <span className="lbl">اگر درست شده تأیید کنید. اگر نه، بگویید تا دوباره بررسی شود. بی‌پاسخ، پس از ۷ روز خودکار بسته می‌شود.</span>
                  <div className="grid2"><button className="btn crit" type="button" onClick={() => setPanel('reopen')}>هنوز مشکل دارد</button><button className="btn" type="button" onClick={() => setPanel('confirm')}>درست شد</button></div>
                </>
              )
            ) : null}
            {r.can.reopen && (panel === 'reopen' || r.status === 'CLOSED') ? (
              panel === 'reopen' ? (
                <>
                  <div className="field"><label htmlFor="ro">چه چیزی هنوز درست نشده؟</label><textarea id="ro" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} /></div>
                  <div className="grid2"><button className="btn sec" type="button" onClick={() => setPanel('')}>انصراف</button><button className="btn crit" type="button" disabled={busy || text.trim().length < 5} onClick={() => void act('/reopen', { reason: text.trim() }, 'دوباره باز شد و به مدیر خبر رسید.')}>باز کردن دوباره</button></div>
                </>
              ) : <button className="btn sec" type="button" onClick={() => setPanel('reopen')}>مشکل برگشته است</button>
            ) : null}
            {r.can.follow ? (
              r.followed ? <span className="lbl">این گزارش را دنبال می‌کنید؛ هر خبری از آن به شما هم می‌رسد.</span>
                : <button className="btn sec" type="button" disabled={busy} onClick={() => void act('/follow', {}, 'دنبالش می‌کنید. مدیر می‌بیند این مشکل چند واحد را درگیر کرده.')}>من هم همین مشکل را دارم</button>
            ) : null}
            {r.can.withdraw ? <button className="btn crit" type="button" disabled={busy} onClick={() => void move('CANCELED', 'ثبت‌کننده پس گرفت')}>پس گرفتن درخواست</button> : null}
          </Card>
        ) : null}

        {/* the building's side */}
        {r.can.manage || r.can.markDone || r.can.cost ? (
          <Card className="form">
            <span className="lbl cardh">رسیدگی</span>
            {r.can.manage && panel === '' ? (
              <>
                {r.status === 'RECEIVED' ? <button className="btn sec" type="button" disabled={busy} onClick={() => void move('REVIEWING')}>شروع بررسی</button> : null}
                <button className="btn sec" type="button" onClick={() => setPanel('assign')}>{r.status === 'ASSIGNED' ? 'تغییر مسئول' : 'ارجاع به کارکنان یا پیمانکار'}</button>
                <div className="prio" role="group" aria-label="اولویت">
                  {(Object.keys(PRIORITY_FA) as RequestPriority[]).map((p) => (
                    <button key={p} type="button" aria-pressed={r.priority === p} className={`${PRIORITY_FA[p].tone}${r.priority === p ? ' on' : ''}`} disabled={busy} onClick={() => void act('/priority', { priority: p }, `اولویت: ${PRIORITY_FA[p].label}`)}><b>{PRIORITY_FA[p].label}</b><small>{PRIORITY_FA[p].hint}</small></button>
                  ))}
                </div>
              </>
            ) : null}
            {panel === 'assign' ? (
              <>
                <div className="field">
                  <label htmlFor="as">از کارکنان ساختمان</label>
                  <select id="as" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                    <option value="">هیچ‌کدام</option>
                    {people?.map((p) => <option key={p.id} value={p.id}>{p.displayName ?? faDigits(p.phone)}{p.role === 'MANAGER' ? ' (مدیر)' : ''}</option>)}
                  </select>
                </div>
                <div className="field"><label htmlFor="ct">یا پیمانکار بیرونی</label><input id="ct" value={contractor} onChange={(e) => setContractor(e.target.value)} placeholder="مثلاً: آسانسور پارس" /></div>
                <div className="field ltr"><label htmlFor="cp">تلفن پیمانکار</label><input id="cp" value={cphone} onChange={(e) => setCphone(e.target.value)} inputMode="tel" /></div>
                <div className="grid2"><button className="btn sec" type="button" onClick={() => setPanel('')}>انصراف</button><button className="btn" type="button" disabled={busy || (!assignee && contractor.trim().length < 2)} onClick={() => void act('/assign', { ...(assignee ? { assigneeId: assignee } : {}), ...(contractor.trim() ? { contractor: contractor.trim() } : {}), ...(cphone.trim() ? { contractorPhone: cphone.trim() } : {}) }, 'ارجاع شد و به مسئول خبر رسید.')}>ارجاع</button></div>
              </>
            ) : null}
            {r.can.markDone && panel === '' ? <button className="btn" type="button" disabled={busy} onClick={() => void move('DONE')}>کار انجام شد</button> : null}
            {r.can.manage && panel === '' ? <button className="btn crit" type="button" onClick={() => setPanel('cancel')}>لغو درخواست</button> : null}
            {panel === 'cancel' ? (
              <>
                <div className="field"><label htmlFor="cn">دلیل لغو (ساکن می‌بیند)</label><input id="cn" value={text} onChange={(e) => setText(e.target.value)} placeholder="مثلاً: تکراری بود؛ ادامه در درخواست ۱۰۴۲" /></div>
                <div className="grid2"><button className="btn sec" type="button" onClick={() => setPanel('')}>انصراف</button><button className="btn crit" type="button" disabled={busy || text.trim().length < 5} onClick={() => void move('CANCELED', text.trim())}>لغو</button></div>
              </>
            ) : null}
            {r.can.cost && panel === '' ? <button className="btn sec" type="button" onClick={() => { setCost(r.costRial ? toman(r.costRial).replace(/٬/g, '') : ''); setPanel('cost'); }}>{r.costRial ? 'تغییر هزینه' : 'ثبت هزینهٔ این کار'}</button> : null}
            {panel === 'cost' ? (
              <>
                <div className="field num"><label htmlFor="cs">هزینه (تومان)</label><input id="cs" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} />{costRial ? <span className="hint">{toman(costRial)} تومان</span> : null}</div>
                <span className="lbl">پرداخت خود هزینه از «ثبت هزینه» و با همان تأییدهای همیشگی انجام می‌شود؛ این مبلغ فقط برای سابقهٔ کار است.</span>
                <div className="grid2"><button className="btn sec" type="button" onClick={() => setPanel('')}>انصراف</button><button className="btn" type="button" disabled={busy || !costRial} onClick={() => void act('/cost', { costRial }, 'هزینه ثبت شد.')}>ثبت</button></div>
              </>
            ) : null}
          </Card>
        ) : null}

        <Card>
          <span className="lbl cardh">روند</span>
          <ol className="timeline">
            {r.events.map((e) => (
              <li key={e.id} className={`${e.internal ? 'internal' : ''} ${e.byStaff ? 'staff' : ''}`}>
                <i />
                <div>
                  <b>{e.kind === 'status' && e.status ? REQ_STATUS[e.status].label : e.kind === 'priority' && e.note ? `اولویت: ${PRIORITY_FA[e.note as RequestPriority]?.label ?? e.note}` : EVENT_FA[e.kind] ?? e.kind}</b>
                  {e.internal ? <span className="chip neutral">داخلی</span> : null}
                  {e.note && e.kind !== 'priority' ? <p>{e.kind === 'cost' ? `${toman(e.note)} تومان` : e.note}</p> : null}
                  <small>{jalaliDateTime(e.createdAt)}{e.actor?.displayName ? ` · ${e.actor.displayName}` : e.byStaff ? ' · مدیریت ساختمان' : ''}</small>
                </div>
              </li>
            ))}
          </ol>
          {canTalk && r.status !== 'CANCELED' ? (
            <div className="form" style={{ marginTop: 8 }}>
              <div className="field"><label htmlFor="msg">پیام</label><textarea id="msg" value={panel === '' ? text : ''} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={panel !== ''} /></div>
              {isStaff ? <label className="check"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> یادداشت داخلی (ساکن نمی‌بیند)</label> : null}
              <button className="btn sec" type="button" disabled={busy || panel !== '' || !text.trim()} onClick={() => void act('/notes', { text: text.trim(), internal }, internal ? 'یادداشت داخلی ثبت شد.' : 'پیام فرستاده شد.')}>فرستادن</button>
            </div>
          ) : null}
        </Card>
      </main>
    </>
  );
}
