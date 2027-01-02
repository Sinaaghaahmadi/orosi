'use client';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { ACTION_FA, type Field, type ImportJob, JOB_FA, reportUrl, ROLE_FA, type RowPlan, STATUS, UNIT_FA } from '@/lib/imports';
import { useSession } from '@/lib/session';

/** IM-02 The dry run: how each column was read, what each row will do, and one button that commits it all. */
export default function ImportReviewPage() {
  return <StaffGate roles={['MANAGER']} title="پیش‌نمایش بارگذاری"><Review /></StaffGate>;
}

const BY_FA = { header: 'از نام ستون', content: 'از محتوا', manual: 'دستی' } as const;
const phone = (p: string) => p.replace('+98', '0');

function Review() {
  const { id } = useParams<{ id: string }>();
  const { buildingId } = useSession();
  const router = useRouter();
  const [job, setJob] = useState<ImportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | RowPlan['status']>('all');
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(() => {
    if (buildingId) api<ImportJob>(`/buildings/${buildingId}/imports/${id}`).then((j) => { setJob(j); if (j.summary.error) setFilter('error'); }).catch((e) => setError(e.message));
  }, [buildingId, id]);
  useEffect(() => { load(); }, [load]);

  const patch = async (body: { mapping?: (Field | null)[]; headerRow?: number | null; updateExisting?: boolean }) => {
    if (!job || !buildingId) return;
    setBusy(true); setError(null);
    try { setJob(await api<ImportJob>(`/buildings/${buildingId}/imports/${id}`, { method: 'PATCH', json: { mapping: job.columns.map((c) => c.field), ...body } })); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };
  const setField = (col: number, f: Field | null) => {
    if (!job) return;
    // a field lives on one column: picking it here frees it elsewhere
    const mapping = job.columns.map((c) => (c.col === col ? f : c.field === f ? null : c.field));
    void patch({ mapping });
  };
  const act = async (path: 'commit' | 'discard') => {
    if (!buildingId) return;
    setBusy(true); setError(null);
    try { await api(`/buildings/${buildingId}/imports/${id}/${path}`, { json: {} }); setConfirm(false); load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  const rows = useMemo(() => job?.rows.filter((r) => filter === 'all' || r.status === filter) ?? [], [job, filter]);
  if (error && !job) return <><TopBar title="پیش‌نمایش بارگذاری" back="/console/import" /><main className="screen financeDesk pairedDesk"><ErrorNote message={error} /></main></>;
  if (!job) return <><TopBar title="پیش‌نمایش بارگذاری" back="/console/import" /><main className="screen financeDesk pairedDesk"><Skeleton h={120} n={3} /></main></>;

  const s = job.summary;
  const draft = job.status === 'DRAFT';
  const people = s.peopleAdd + s.peopleInvite;
  const work = s.unitsNew + s.unitsUpdate + people;

  return (
    <>
      <TopBar title="پیش‌نمایش بارگذاری" sub={job.fileName} back="/console/import" />
      <main className="screen financeDesk pairedDesk">
        {error ? <ErrorNote message={error} /> : null}
        {job.status === 'COMMITTED' && s.committed ? (
          <div className="banner ok" role="status">
            ثبت شد{job.committedAt ? ` (${jalaliDate(job.committedAt)})` : ''}: {faDigits(s.committed.units)} واحد جدید{s.committed.updated ? `، ${faDigits(s.committed.updated)} واحد به‌روز` : ''}، {faDigits(s.committed.added)} نفر افزوده و {faDigits(s.committed.invited)} نفر دعوت شدند.{s.committed.skipped ? ` ${faDigits(s.committed.skipped)} ردیف خطادار وارد نشد؛ گزارش را بگیرید، درستش کنید و دوباره بارگذاری کنید.` : ''}
          </div>
        ) : job.status === 'DISCARDED' ? <div className="banner">این بارگذاری کنار گذاشته شد و چیزی ثبت نشد.</div> : null}

        <div className="tally" aria-label="خلاصه">
          <div className="t-ok"><b>{faDigits(s.ok)}</b><small>آماده</small></div>
          <div className="t-warn"><b>{faDigits(s.warn)}</b><small>با هشدار</small></div>
          <div className="t-crit"><b>{faDigits(s.error)}</b><small>خطا</small></div>
        </div>

        <Card>
          <span className="lbl cardh">{draft ? 'چه اتفاقی می‌افتد' : 'چه اتفاقی افتاد'}</span>
          <dl className="kv">
            <dt>واحد جدید</dt><dd>{faDigits(s.unitsNew)}</dd>
            {s.unitsSame ? <><dt>واحد موجود، بدون تغییر</dt><dd>{faDigits(s.unitsSame)}</dd></> : null}
            {s.unitsUpdate ? <><dt>واحد موجود که به‌روز می‌شود</dt><dd>{faDigits(s.unitsUpdate)}</dd></> : null}
            {s.unitsKeep ? <><dt>واحد موجود با مقدار متفاوت (دست نمی‌خورد)</dt><dd>{faDigits(s.unitsKeep)}</dd></> : null}
            <dt>نفر که همین حالا افزوده می‌شود</dt><dd>{faDigits(s.peopleAdd)}</dd>
            <dt>نفر که دعوت می‌شود</dt><dd>{faDigits(s.peopleInvite)}</dd>
            {s.peopleExisting ? <><dt>از قبل عضو یا دعوت‌شده</dt><dd>{faDigits(s.peopleExisting)}</dd></> : null}
            {s.skip ? <><dt>ردیف جمع یا توضیح (نادیده)</dt><dd>{faDigits(s.skip)}</dd></> : null}
          </dl>
          {draft && s.unitsKeep ? (
            <label className="check"><input type="checkbox" checked={job.updateExisting} disabled={busy} onChange={(e) => void patch({ updateExisting: e.target.checked })} />واحدهای موجود را هم از فایل به‌روز کن (طبقه و متراژ)</label>
          ) : null}
        </Card>

        <Card>
          <span className="lbl cardh">ستون‌ها چطور خوانده شدند</span>
          {job.problems.length ? <div className="banner crit">{job.problems.join(' ')}</div> : null}
          <div className="maprows">
            {job.columns.map((c) => (
              <div key={c.col} className={`maprow${c.field ? '' : ' off'}`}>
                <div className="src">
                  <b>{c.header ? <bdi>{c.header}</bdi> : `ستون ${faDigits(c.col + 1)} (بی‌نام)`}</b>
                  <small>{c.sample.length ? c.sample.map((x, i) => <bdi key={i}>{x}</bdi>).reduce<React.ReactNode[]>((a, x, i) => (i ? [...a, '، ', x] : [x]), []) : 'خالی'}</small>
                </div>
                <div className="dst">
                  {draft ? (
                    <select aria-label={`ستون ${c.header || c.col + 1}`} value={c.field ?? ''} disabled={busy} onChange={(e) => setField(c.col, (e.target.value || null) as Field | null)}>
                      <option value="">نادیده بگیر</option>
                      {job.fields.map((f) => <option key={f.key} value={f.key}>{f.fa}</option>)}
                    </select>
                  ) : <span>{job.fields.find((f) => f.key === c.field)?.fa ?? 'نادیده'}</span>}
                  {c.field && c.by ? <span className={`chip ${c.by === 'manual' ? 'info' : c.confidence >= 0.75 ? 'ok' : 'warn'}`}>{BY_FA[c.by]}</span> : null}
                </div>
              </div>
            ))}
          </div>
          {draft ? (
            <div className="field">
              <label htmlFor="hr">ردیف سرستون‌ها</label>
              <select id="hr" value={job.headerRow ?? ''} disabled={busy} onChange={(e) => void patch({ headerRow: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">فایل سرستون ندارد</option>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>ردیف {faDigits(i + 1)}</option>)}
              </select>
            </div>
          ) : null}
        </Card>

        <div className="filters" role="group" aria-label="فیلتر ردیف‌ها">
          {([['all', 'همه', s.rows], ['error', 'خطا', s.error], ['warn', 'هشدار', s.warn], ['ok', 'آماده', s.ok], ['skip', 'ردشده', s.skip]] as const).filter(([k, , n]) => k === 'all' || n > 0).map(([k, l, n]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} ({faDigits(n)})</button>
          ))}
        </div>
        <Card>
          <div className="list">
            {!job.rows.length && !draft ? <Empty text="جزئیات ردیف‌ها در گزارش اکسل آمده است." /> : rows.length === 0 ? <Empty text="ردیفی با این وضعیت نیست." /> : rows.slice(0, 300).map((r) => (
              <div key={r.line} className={`imrow ${r.status}`}>
                <div className="head">
                  <span className="ln">ردیف {faDigits(r.line)}</span>
                  <b>{r.unit ? `واحد ${faDigits(r.unit)}` : 'بدون واحد'}</b>
                  {r.floor !== null || r.area ? <small>{r.floor !== null ? `طبقه ${faDigits(r.floor)}` : ''}{r.floor !== null && r.area ? ' · ' : ''}{r.area ? `${faDigits(r.area)} م²` : ''}</small> : null}
                  <span className={`chip ${STATUS[r.status].tone}`}>{STATUS[r.status].fa}</span>
                </div>
                {r.unitAction || r.persons.length ? (
                  <ul className="acts">
                    {r.unitAction ? <li>{UNIT_FA[r.unitAction]}</li> : null}
                    {r.persons.map((p, i) => <li key={i}>{ROLE_FA[p.role]}{p.name ? ` ${p.name}` : ''} · <bdi dir="ltr">{faDigits(phone(p.phone))}</bdi> · {ACTION_FA[p.action]}</li>)}
                  </ul>
                ) : null}
                {r.issues.length ? <ul className="iss">{r.issues.map((x, i) => <li key={i} className={x.level}>{x.msg}</li>)}</ul> : null}
              </div>
            ))}
            {rows.length > 300 ? <p className="lbl">{faDigits(rows.length - 300)} ردیف دیگر در گزارش اکسل آمده است.</p> : null}
          </div>
        </Card>

        <Card className="form">
          {draft ? (
            confirm ? (
              <>
                <div className="banner info">با تأیید، {faDigits(s.unitsNew)} واحد ساخته{s.unitsUpdate ? `، ${faDigits(s.unitsUpdate)} واحد به‌روز` : ''} و {faDigits(people)} نفر افزوده یا دعوت می‌شوند. همه با هم ثبت می‌شود یا هیچ‌کدام.{s.error ? ` ${faDigits(s.error)} ردیف خطادار کنار می‌ماند.` : ''}</div>
                <button className="btn" type="button" disabled={busy} onClick={() => void act('commit')}>{busy ? '…' : 'بله، ثبت کن'}</button>
                <button className="btn sec" type="button" disabled={busy} onClick={() => setConfirm(false)}>بازگشت</button>
              </>
            ) : (
              <>
                <button className="btn" type="button" disabled={busy || !!job.problems.length || work === 0} onClick={() => setConfirm(true)}>
                  {work === 0 ? 'چیز تازه‌ای برای ثبت نیست' : `ثبت ${faDigits(s.unitsNew + s.unitsUpdate)} واحد و ${faDigits(people)} نفر`}
                </button>
                <button className="btn crit" type="button" disabled={busy} onClick={() => void act('discard')}>کنار گذاشتن این فایل</button>
              </>
            )
          ) : (
            <button className="btn sec" type="button" onClick={() => router.push('/console/units')}>رفتن به واحدها و افراد</button>
          )}
          {buildingId ? <a className="btn sec" href={reportUrl(buildingId, job.id)} download>گزارش اکسل ردیف‌به‌ردیف</a> : null}
          <span className="lbl">وضعیت: <span className={`chip ${JOB_FA[job.status].tone}`}>{JOB_FA[job.status].fa}</span> · بارگذاری {jalaliDate(job.createdAt)}</span>
        </Card>
      </main>
    </>
  );
}
