'use client';
import { DocStrip } from '@/components/Docs';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Amount, Card, ErrorNote, Eyebrow, Skeleton } from '@/components/ui';
import { api, apiUrl, type ClearanceView, type DuesMine, type Statement } from '@/lib/api';
import { faDigits, jalaliDate, toman } from '@/lib/format';
import { tomanToRial } from '@/lib/input';
import { tehranDay } from '@/lib/lobby';
import { shrinkPhoto } from '@/lib/requests';
import { useSession } from '@/lib/session';

const PAY: Record<string, { label: string; tone: string }> = {
  PENDING: { label: 'در انتظار تطبیق حسابدار', tone: 'warn' },
  POSTED: { label: 'در دفتر نشست', tone: 'ok' },
  REJECTED: { label: 'تأیید نشد', tone: 'crit' },
};

/** DU-01 «حساب واحد»: what the unit owes, a transfer report with its receipt, past payments, the no-debt certificate. */
export default function DuesPage() {
  return <Suspense fallback={null}><Dues /></Suspense>;
}

import {UnitHistory,type HistoryData} from '@/components/UnitHistory';
function Dues() {
  const id = useSearchParams().get('statement');
  const { buildingId, unit, me } = useSession();
  const key = JSON.stringify([me?.id, buildingId, unit?.id, id]);
  return id === null ? <AccountPage key={key} /> : <StatementAccount key={key} id={id} />;
}

function StatementAccount({ id }: { id: string }) {
  const { buildingId, setBuildingId, me, loading } = useSession();
  const [statement, setStatement] = useState<Statement | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (id) api<Statement>(`/statements/${encodeURIComponent(id)}`)
      .then(s => { if (active) setStatement(s); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [id]);

  const back = <Link className="btn sec" href="/statements">بازگشت به صورت‌حساب‌ها</Link>;
  if (!id || error) return <main className="screen"><ErrorNote message={error || 'شناسهٔ صورت‌حساب معتبر نیست.'} />{back}</main>;
  if (loading || !statement) return <main className="screen"><Skeleton h={160} /></main>;
  const { building, unit, outstandingRial } = statement;
  const resident = me?.memberships.some(m => m.building.id === building.id &&
    m.unit?.id === unit.id && ['OWNER', 'TENANT', 'PROXY'].includes(m.role));
  if (!resident || statement.id !== id || !outstandingRial || outstandingRial === '0') {
    return <main className="screen"><ErrorNote message="گزارش از این مسیر فقط برای ساکن همان واحد و صورت‌حساب دارای مانده فعال است." />{back}</main>;
  }
  if (buildingId !== building.id) return <main className="screen">
    <Card><p>این صورت‌حساب متعلق به {building.name}، واحد {faDigits(unit.number)} است.</p>
      <button type="button" className="btn" onClick={() => setBuildingId(building.id)}>تغییر ساختمان به {building.name}</button>
      {back}
    </Card>
  </main>;
  return <AccountPage statement={statement} />;
}

function AccountPage({ statement }: { statement?: Statement }) {
  const { buildingId, roles, unit:activeUnit, me } = useSession();
  const buildingName = me?.memberships.find(m => m.building.id === buildingId)?.building.name;
  const [data, setData] = useState<DuesMine | null>(null);
  const [review, setReview]=useState(false);
  const [unitPick, setUnitPick] = useState('');
  const [open, setOpen] = useState(!!statement);
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');
  const [day, setDay] = useState(0);
  const [receipt, setReceipt] = useState<{ mime: string; dataBase64: string; preview: string } | null>(null);
  const [purpose, setPurpose] = useState('');
  const [cert, setCert] = useState<ClearanceView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const owner = roles.includes('OWNER') || roles.includes('PROXY');

  const [tick, setTick] = useState(0);
  const load = () => setTick((t) => t + 1);
  useEffect(() => {
    if (buildingId) api<DuesMine>(`/buildings/${buildingId}/dues/mine`).then(setData).catch((e) => setError(e.message));
  }, [buildingId, tick]);

  const unit = statement ? data?.units.find(u => u.id === statement.unit.id) : data?.units.find((u) => u.id === (unitPick||activeUnit?.id)) ?? data?.units[0];
  const owed = unit ? BigInt(unit.owedRial) : 0n;
  const amountRial = tomanToRial(amount);
  const report = () => {
    if (!unit || !amountRial || busy || ref.trim().length<4) return;
    if(!review){setReview(true);return;}
    setBusy(true); setError(null); setOk(null);
    api(`/buildings/${buildingId}/dues/report`, { json: { ...(statement ? { statementId: statement.id, expectedOutstandingRial: statement.outstandingRial } : {}), unitId: unit.id, amountRial, bankReference: ref.trim(), paidOn: new Date(`${tehranDay(-day)}T12:00:00+03:30`).toISOString(), ...(receipt ? { receipt: { mime: receipt.mime, dataBase64: receipt.dataBase64 } } : {}) } })
      .then(() => { setOk('گزارش واریز ثبت شد. حسابدار با صورت‌حساب بانک تطبیق می‌دهد و نتیجه را در اعلان‌ها می‌بینید.'); setReview(false); setOpen(false); setAmount(''); setRef(''); setReceipt(null); load(); })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const clear = () => {
    if (!unit) return;
    setBusy(true); setError(null); setOk(null);
    api<ClearanceView>(`/buildings/${buildingId}/dues/clearance`, { json: { unitId: unit.id, ...(purpose.trim() ? { purpose: purpose.trim() } : {}) } })
      .then((c) => { setCert(c); load(); })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  };

  if (statement && data && !unit) return <main className="screen"><ErrorNote message="واحد صورت‌حساب در دسترس نیست." /><Link href="/statements">صورت‌حساب‌ها</Link></main>;
  if (data && !data.units.length) return <><TopBar title="حساب واحد" back="/home" /><main className="screen"><Card><p style={{ margin: 0 }}>این بخش برای ساکنان واحدهاست.</p></Card></main></>;
  const last = cert ?? data?.clearances.find((c) => c.valid && c.unit === unit?.number) ?? null;

  return (
    <>
      <TopBar title="حساب واحد" sub={unit ? `واحد ${faDigits(unit.number)}` : undefined} back="/statements" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {!statement && data && data.units.length > 1 ? <div className="filters" role="group" aria-label="واحد">{data.units.map((u) => <button key={u.id} type="button" aria-pressed={u.id === unit?.id} disabled={busy} onClick={() => {if(u.id!==unit?.id){setReview(false);setDay(0);setUnitPick(u.id);setAmount('');setRef('');setReceipt(null);setCert(null);setOpen(false);setOk(null);setError(null);}}}>واحد {faDigits(u.number)}</button>)}</div> : null}

        {!data || !unit ? <Skeleton h={160} /> : (
          <Card className="royal">
            <Eyebrow brand="حساب">مانده از روی دفتر</Eyebrow>
            {owed > 0n ? <><Amount rial={owed.toString()} size="hero" /><span className="lbl">بدهکار؛ با هر پرداخت تأییدشده همین‌جا کم می‌شود.</span></> : owed < 0n ? <><Amount rial={(-owed).toString()} size="hero" /><span className="lbl">بستانکار؛ از شارژ ماه‌های بعد کم می‌شود.</span></> : <><b className="poll-q">تسویه</b><span className="lbl">این واحد هیچ بدهی‌ای ندارد.</span></>}
            {!open&&<p className="lbl">درگاه بانکی هنوز فعال نیست. اگر به حساب ساختمان واریز کرده‌اید، رسید را اینجا ثبت کنید.</p>}
            {!open ? <button className="btn" type="button" onClick={() => setOpen(true)}>واریز کرده‌ام: گزارش واریز</button> : null}
          </Card>
        )}

        {process.env.NEXT_PUBLIC_FINANCE_V2==='true'&&unit&&data&&buildingId&&!open&&<UnitHistory key={unit.id} data={data as DuesMine & HistoryData} id={unit.id} building={buildingId}/>}
        {open && unit ? (
          <Card className="sheet">
            <form className="form" onSubmit={(e) => { e.preventDefault(); report(); }}>
              <span className="lbl cardh">{review?'بازبینی واریز':'گزارش واریز'} · {buildingName} · واحد {faDigits(unit.number)}</span>
              {statement && <p>صورت‌حساب {statement.period.label} · مانده {toman(statement.outstandingRial!)} تومان</p>}
              <p className="lbl">مبلغ واقعی رسید را وارد کنید. پس از تأیید حسابدار، واریز ابتدا بدهی‌های قدیمی‌تر واحد را پوشش می‌دهد.</p>
              {review&&amountRial?<div className="card">
                <strong>{toman(amountRial)} تومان</strong>
                <p>کد پیگیری <bdi>{ref}</bdi></p>
                <p>روز واریز {jalaliDate(new Date(tehranDay(-day)+'T12:00:00+03:30').toISOString())}</p>
                <button type="button" className="btn sec" disabled={busy} onClick={()=>setReview(false)}>اصلاح اطلاعات</button>
              </div>:<>
              <div className="field num"><label htmlFor="amt">مبلغ روی رسید (تومان)</label><input id="amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />{amountRial ? <span className="hint">{toman(amountRial)} تومان</span> : amount ? <span className="hint" style={{ color: 'var(--crit)' }}>فقط رقم، به تومان</span> : null}</div>
              <div className="field ltr"><label htmlFor="ref">شمارهٔ پیگیری یا ارجاع بانک</label><input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={40} dir="ltr" /></div>
              <div className="field"><span>روز واریز</span>
                <div className="filters" role="group" aria-label="روز">{[0, 1, 2, 3].map((d) => <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(d)}>{d === 0 ? 'امروز' : d === 1 ? 'دیروز' : `${faDigits(d)} روز پیش`}</button>)}</div>
              </div>
              <div className="field"><span>عکس رسید (اختیاری، تطبیق را سریع‌تر می‌کند)</span>
                <div className="thumbs">
                  {receipt ? <figure>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={receipt.preview} alt="رسید" /><button type="button" aria-label="حذف رسید" onClick={() => setReceipt(null)}>×</button></figure> : (
                    <label className="add">+<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) shrinkPhoto(f).then(setReceipt).catch(() => setError('این عکس خوانده نشد')); }} /></label>
                  )}
                </div>
              </div>
              </>}
              <div className="grid2"><button className="btn sec" type="button" disabled={busy} onClick={() => {setReview(false);setOpen(false)}}>انصراف</button><button className="btn" type="submit" disabled={busy || !amountRial || ref.trim().length < 4}>{busy?'در حال ثبت…':review?'تأیید و ثبت':'بازبینی'}</button></div>
              <p className="lbl" style={{ margin: 0 }}>تا حسابدار تطبیق ندهد چیزی در دفتر ثبت نمی‌شود. اگر تأیید نشود، دلیلش را در اعلان‌ها می‌بینید.</p>
            </form>
          </Card>
        ) : null}

        <Card>
          <span className="lbl cardh">سوابق واریز بانکی</span>
          <div className="list">
            {!data ? <Skeleton h={56} n={2} /> : data.payments.filter((p) => p.unit === unit?.number).length === 0 ? <p className="lbl" style={{ margin: 0 }}>گزارش واریز بانکی جداگانه‌ای برای این واحد ثبت نشده است. وضعیت تسویه از ماندهٔ دفتر در بالای صفحه محاسبه می‌شود.</p> : data.payments.filter((p) => p.unit === unit?.number).map((p) => (
              <div key={p.id} className="row">
                <div className="grow">
                  <span className="t"><Amount rial={p.amountRial} size="table" /></span>
                  <small><bdi dir="ltr">{p.bankReference}</bdi> · {jalaliDate(p.paidOn ?? p.createdAt)}{p.source === 'RESIDENT' ? ' · گزارش شما' : ' · ثبت دفتر'}</small>
                  {p.status === 'REJECTED' && p.reason ? <small className="late">{p.reason}</small> : null}
                  {p.hasReceipt ? <DocStrip size="sm" items={[{ key: p.id, src: apiUrl(`/buildings/${buildingId}/dues/payments/${p.id}/receipt`), mime: 'image/jpeg', label: 'رسید واریز', sub: p.bankReference }]} /> : null}
                </div>
                <div className="trail"><span className={`chip ${PAY[p.status].tone}`}>{PAY[p.status].label}</span></div>
              </div>
            ))}
          </div>
        </Card>

        {owner ? (
          <Card>
            <span className="lbl cardh">گواهی عدم بدهی</span>
            {last ? (
              <div className="cert">
                <b>گواهی شمارهٔ {faDigits(last.number)} · واحد {faDigits(last.unit)}</b>
                <span>صادر شده {jalaliDate(last.issuedAt)} · معتبر تا {jalaliDate(last.validUntil)}</span>
                <span className="code"><small>کد استعلام</small><b dir="ltr">{last.code}</b></span>
                <Link className="btn sec" href={`/c/${last.code}`}>صفحهٔ استعلام برای خریدار یا مشاور املاک</Link>
              </div>
            ) : owed > 0n ? (
              <p className="lbl" style={{ margin: 0 }}>بعد از تسویهٔ {toman(owed.toString())} تومان، گواهی همین‌جا صادر می‌شود.</p>
            ) : (
              <>
                <p className="lbl" style={{ margin: 0 }}>برای فروش یا اجاره: گواهی از روی دفتر صادر می‌شود، ۳۰ روز اعتبار دارد و هر کس کدش را داشته باشد می‌تواند درستی‌اش را ببیند.</p>
                <div className="field"><label htmlFor="pp">برای چه؟ (اختیاری)</label><input id="pp" value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={120} placeholder="مثلاً فروش واحد" /></div>
                <button className="btn" type="button" disabled={busy} onClick={clear}>صدور گواهی عدم بدهی</button>
              </>
            )}
          </Card>
        ) : null}
      </main>
    </>
  );
}
