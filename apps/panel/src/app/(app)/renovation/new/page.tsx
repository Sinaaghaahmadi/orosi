'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { JalaliDate } from '@/components/JalaliDate';
import { TopBar } from '@/components/Shell';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Permit, type PermitsMine } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { jalaliParts } from '@/lib/jalali';
import { SCOPE, ymdOf } from '@/lib/renovation';
import { useSession } from '@/lib/session';

const HOURS = ['07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];

/** RN-02 Ask for a permit: what work, who does it, which days and hours. */
export default function NewPermitPage() {
  const router = useRouter();
  const { buildingId } = useSession();
  const [mine, setMine] = useState<PermitsMine | null>(null);
  const [years] = useState(() => { const y = jalaliParts(new Date())[0]; return [y, y + 1]; });
  const [unitId, setUnitId] = useState('');
  const [scope, setScope] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [contractor, setContractor] = useState('');
  const [phone, setPhone] = useState('');
  const [crew, setCrew] = useState('');
  const [startsOn, setStartsOn] = useState<string | null>(null);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [from, setFrom] = useState('08:00');
  const [to, setTo] = useState('17:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (buildingId) api<PermitsMine>(`/buildings/${buildingId}/renovations/mine`).then((m) => { setMine(m); setUnitId(m.canAsk[0]?.id ?? ''); }).catch((e) => setError(e.message));
  }, [buildingId]);

  const toggle = (s: string) => setScope((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]));
  const crewN = crew ? Number(crew.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) : null;
  const ok = !!unitId && scope.length > 0 && description.trim().length >= 10 && !!startsOn && !!endsOn && startsOn <= endsOn && from < to && (crewN === null || (crewN >= 1 && crewN <= 50));
  const submit = () => {
    if (!buildingId || !startsOn || !endsOn) return;
    setBusy(true); setError(null);
    api<Permit>(`/buildings/${buildingId}/renovations`, {
      json: {
        unitId, scope, description: description.trim(), startsOn: ymdOf(startsOn), endsOn: ymdOf(endsOn), hoursFrom: from, hoursTo: to,
        ...(contractor.trim() ? { contractor: contractor.trim() } : {}), ...(phone.trim() ? { contractorPhone: phone.trim() } : {}), ...(crewN ? { crew: crewN } : {}),
      },
    })
      .then((p) => router.replace(`/renovation/${p.id}`))
      .catch((e) => { setError(e.message); setBusy(false); });
  };

  return (
    <>
      <TopBar title="درخواست مجوز بازسازی" back="/renovation" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {mine === null ? <Skeleton h={300} /> : !mine.canAsk.length ? <ErrorNote message="درخواست بازسازی را مالک واحد یا وکیل او ثبت می‌کند." /> : (
          <Card>
            <form className="form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              {mine.canAsk.length > 1 ? (
                <div className="field"><label htmlFor="un">واحد</label>
                  <select id="un" value={unitId} onChange={(e) => setUnitId(e.target.value)}>{mine.canAsk.map((u) => <option key={u.id} value={u.id}>{faDigits(u.number)}</option>)}</select>
                </div>
              ) : null}
              <div className="field"><span>چه کاری</span>
                <div className="chips" role="group" aria-label="نوع کار">{Object.entries(SCOPE).map(([k, v]) => <button key={k} type="button" aria-pressed={scope.includes(k)} onClick={() => toggle(k)}>{v}</button>)}</div>
              </div>
              <div className="field"><label htmlFor="de">شرح کار</label><textarea id="de" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} placeholder="مثلاً تعویض لوله‌های آشپزخانه و کاشی دیوار؛ نخاله با کیسه بیرون می‌رود" /></div>
              <div className="grid2">
                <div className="field"><label htmlFor="co">پیمانکار</label><input id="co" value={contractor} onChange={(e) => setContractor(e.target.value)} maxLength={80} /></div>
                <div className="field ltr"><label htmlFor="cp">تلفن پیمانکار</label><input id="cp" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" maxLength={20} /></div>
              </div>
              <div className="field num"><label htmlFor="cr">تعداد کارگر در روز</label><input id="cr" inputMode="numeric" value={crew} onChange={(e) => setCrew(e.target.value)} maxLength={2} /></div>
              <JalaliDate id="so" label="روز شروع" value={startsOn} onChange={setStartsOn} years={years} />
              <JalaliDate id="eo" label="روز پایان" value={endsOn} onChange={setEndsOn} years={years} />
              {startsOn && endsOn && startsOn > endsOn ? <span className="hint" style={{ color: 'var(--crit)' }}>پایان باید بعد از شروع باشد.</span> : <span className="hint">هر مجوز حداکثر {faDigits(mine.limits.maxDays)} روز است.</span>}
              <div className="grid2">
                <div className="field"><label htmlFor="hf">از ساعت</label><select id="hf" value={from} onChange={(e) => setFrom(e.target.value)}>{HOURS.slice(0, -1).map((h) => <option key={h} value={h}>{faDigits(h)}</option>)}</select></div>
                <div className="field"><label htmlFor="ht">تا ساعت</label><select id="ht" value={to} onChange={(e) => setTo(e.target.value)}>{HOURS.slice(1).map((h) => <option key={h} value={h}>{faDigits(h)}</option>)}</select></div>
              </div>
              <button className="btn" type="submit" disabled={busy || !ok}>{busy ? '…' : 'ارسال برای مدیر'}</button>
            </form>
          </Card>
        )}
      </main>
    </>
  );
}
