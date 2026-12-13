'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ReqStatus } from '@/components/Requests';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, ApiError, type Assignee, type MaintenancePlan, type RequestKind } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { CATEGORIES, categoryFa, KIND_FA } from '@/lib/requests';
import { useSession } from '@/lib/session';

const EVERY = [
  [1, 'هر روز'], [7, 'هر هفته'], [14, 'هر دو هفته'], [30, 'هر ماه'], [90, 'هر سه ماه'], [180, 'هر شش ماه'], [365, 'هر سال'],
] as const;

/** MR-02 Planned care: cleaning and service that repeat. Each turn opens a request on its own, assigned if set. */
export default function PlansPage() {
  return <StaffGate roles={['MANAGER', 'BOARD']} title="برنامهٔ دوره‌ای" back="/console/requests"><Plans /></StaffGate>;
}

function Plans() {
  const { buildingId } = useSession();
  const [plans, setPlans] = useState<MaintenancePlan[] | null>(null);
  const [people, setPeople] = useState<Assignee[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<RequestKind>('CLEANING');
  const [category, setCategory] = useState('common');
  const [location, setLocation] = useState('');
  const [every, setEvery] = useState(7);
  const [first, setFirst] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [assignee, setAssignee] = useState('');
  const [contractor, setContractor] = useState('');

  const load = useCallback(() => { if (buildingId) api<MaintenancePlan[]>(`/buildings/${buildingId}/requests/plans`).then(setPlans).catch((e) => setError(e.message)); }, [buildingId]);
  useEffect(() => {
    load();
    if (buildingId) api<Assignee[]>(`/buildings/${buildingId}/requests/assignees`).then(setPeople).catch(() => {});
  }, [load, buildingId]);

  const create = async () => {
    if (!buildingId) return;
    setBusy(true); setError(null); setOk(null);
    try {
      await api(`/buildings/${buildingId}/requests/plans`, { json: { title: title.trim(), kind, category, ...(location.trim() ? { location: location.trim() } : {}), everyDays: every, firstDueAt: new Date(`${first}T08:00:00+03:30`).toISOString(), ...(assignee ? { assigneeId: assignee } : {}), ...(contractor.trim() ? { contractor: contractor.trim() } : {}) } });
      setOk('برنامه ثبت شد. در هر نوبت یک درخواست خودکار باز می‌شود.');
      setTitle(''); setLocation(''); setContractor('');
      load();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };
  const toggle = async (p: MaintenancePlan) => {
    if (!buildingId) return;
    try { await api(`/buildings/${buildingId}/requests/plans/${p.id}`, { method: 'PATCH', json: { active: !p.active } }); load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
  };

  return (
    <>
      <TopBar title="برنامهٔ دوره‌ای" sub="نظافت و سرویس منظم" back="/console/requests" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        <Card>
          <span className="lbl cardh">برنامه‌ها</span>
          <div className="list">
            {plans === null ? <Skeleton h={60} n={2} /> : plans.length === 0 ? <Empty text="هنوز برنامه‌ای نیست. نظافت لابی، سرویس آسانسور و سم‌پاشی را یک بار تعریف کنید." /> : plans.map((p) => (
              <div key={p.id} className="row">
                <div className="grow">
                  <span className="t">{p.title}</span>
                  <small>{KIND_FA[p.kind]} · {categoryFa(p.kind, p.category).fa}{p.location ? ` · ${p.location}` : ''} · {EVERY.find(([d]) => d === p.everyDays)?.[1] ?? `هر ${faDigits(p.everyDays)} روز`}</small>
                  <small>{p.active ? `نوبت بعد: ${jalaliDate(p.nextDueAt)}` : 'متوقف'}{p.last ? <> · آخرین: <Link href={`/requests/${p.last.id}`}>#{faDigits(p.last.number)}</Link></> : null}</small>
                </div>
                <div className="trail">
                  {p.last ? <ReqStatus status={p.last.status} /> : null}
                  <button className="chip neutral" type="button" onClick={() => void toggle(p)}>{p.active ? 'توقف' : 'ادامه'}</button>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="form">
          <span className="lbl cardh">برنامهٔ تازه</span>
          <div className="field"><label htmlFor="pt">عنوان</label><input id="pt" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً: نظافت هفتگی لابی و آسانسورها" /></div>
          <div className="seg" role="group" aria-label="نوع">
            {(['CLEANING', 'REPAIR', 'OTHER'] as RequestKind[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setCategory(CATEGORIES[k][0].id); }}>{k === 'REPAIR' ? 'سرویس و تعمیر' : KIND_FA[k]}</button>)}
          </div>
          <div className="filters" role="group" aria-label="دسته">
            {CATEGORIES[kind].map((c) => <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.fa}</button>)}
          </div>
          <div className="field"><label htmlFor="pl">کجا</label><input id="pl" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="لابی، موتورخانه، پارکینگ…" /></div>
          <div className="field">
            <label htmlFor="pe">هر چند وقت</label>
            <select id="pe" value={every} onChange={(e) => setEvery(Number(e.target.value))}>{EVERY.map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select>
          </div>
          <div className="field ltr"><label htmlFor="pf">نوبت اول</label><input id="pf" type="date" value={first} onChange={(e) => setFirst(e.target.value)} /></div>
          <div className="field">
            <label htmlFor="pa">مسئول (اختیاری)</label>
            <select id="pa" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">بعداً ارجاع می‌دهم</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.displayName ?? faDigits(p.phone)}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="pc">یا پیمانکار (اختیاری)</label><input id="pc" value={contractor} onChange={(e) => setContractor(e.target.value)} placeholder="مثلاً: شرکت آسانسور پارس" /></div>
          <button className="btn" type="button" disabled={busy || title.trim().length < 3} onClick={() => void create()}>ثبت برنامه</button>
        </Card>
      </main>
    </>
  );
}
