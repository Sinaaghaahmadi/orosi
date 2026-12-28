'use client';
import { DocStrip } from '@/components/Docs';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Amount, Card, ErrorNote, Eyebrow, Skeleton } from '@/components/ui';
import { api, apiUrl, type ClearanceView, type DuesMine } from '@/lib/api';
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

type Account=DuesMine & {
 ledger?:{unitId:string;debitRial:string;creditRial:string;entry:{seq:number;createdAt:string;kind:string}}[];
 bills?:{id:string;unitId:string;status:string;dueDate:string;amountRial:string;period:{year:number;month:number}}[];
};
function UnitHistory({data,id,building}:{data:Account;id:string;building:string}){
 const [filter,pick]=useState('all'),[result,show]=useState(''),[busy,wait]=useState(false);
 const bills=(data.bills||[]).filter(x=>x.unitId===id);
 const lines=(data.ledger||[]).filter(x=>x.unitId===id);
 const [limit,more]=useState(12);
 const visible=lines.filter(x=>filter==='all'||(BigInt(x.debitRial)>0n?'debit':'credit')===filter);
 const [now]=useState(()=>Date.now());
 const overdue=bills.filter(b=>b.status!=='PAID'&&Date.parse(b.dueDate)<now);
 return <>
 <Card><Eyebrow brand="مالی">صورت‌حساب‌های منتشرشده</Eyebrow>
 <p className="lbl">مبلغ هر دوره، مبلغ اولیه است. مانده امروز بالای صفحه نمایش داده می‌شود.</p>
 {overdue.length>0&&<p>{faDigits(overdue.length)} صورت‌حساب با سررسید گذشته</p>}
 {bills.map(b=><Link className="row" key={b.id} href={'/statements/'+b.id}><span>{faDigits(b.period.year+' / '+b.period.month)} • {({PAID:'پرداخت شده',PARTIAL:'ناقص',DUE:'پرداخت نشده',OVERDUE:'معوق'} as Record<string,string>)[b.status]}<br/>سررسید {jalaliDate(b.dueDate)}</span><Amount rial={b.amountRial}/></Link>)}
 {!bills.length&&<p>صورت‌حساب منتشرشده‌ای وجود ندارد.</p>}</Card>
 <Card><Eyebrow brand="دفتر">ریز گردش واحد</Eyebrow>
 <div className="filters">{[['all','همه'],['debit','افزایش بدهی'],['credit','کاهش بدهی']].map(([k,t])=><button key={k} aria-pressed={filter===k} onClick={()=>pick(k)}>{t}</button>)}</div>
 {visible.slice(0,limit).map((x,i)=><div className="row" key={i}><span>سند {faDigits(x.entry.seq)} • {jalaliDate(x.entry.createdAt)}<br/>{BigInt(x.debitRial)>0n?'بدهکار':'بستانکار'}</span><Amount rial={BigInt(x.debitRial)>0n?x.debitRial:x.creditRial}/></div>)}
 {!visible.length&&<p>گردشی در این دسته نیست.</p>}{visible.length>limit&&<button className="link" onClick={()=>more(limit+12)}>نمایش بیشتر</button>}</Card>
 {bills.length>0&&<Card><details><summary>اعتراض به صورت‌حساب</summary>
 <p className="lbl">این درخواست در بخش رسیدگی واحد ثبت می‌شود. اطلاعات کارت یا رمز را وارد نکنید.</p>
 <form className="form" onSubmit={async e=>{
 e.preventDefault();const f=new FormData(e.currentTarget);const bill=bills.find(x=>x.id===f.get('bill'));if(!bill||busy)return;
 wait(true);show('');
 try{const r=await api<{request:{number:number;dueAt:string|null}}>('/buildings/'+building+'/requests',{json:{kind:'OTHER',category:'other',scope:'UNIT',unitId:id,title:'اعتراض مالی • '+bill.period.year+'/'+bill.period.month,body:'شناسه صورت‌حساب '+bill.id+'\n'+String(f.get('body')).trim()}});
 show('شماره پیگیری '+faDigits(r.request.number)+(r.request.dueAt?' • مهلت رسیدگی '+jalaliDate(r.request.dueAt):''))}
 catch(e){show(e instanceof Error?e.message:'ثبت انجام نشد')}finally{wait(false)}
 }}>
 <label className="field">دوره<select name="bill">{bills.map(b=><option key={b.id} value={b.id}>{faDigits(b.period.year+'/'+b.period.month)}</option>)}</select></label>
 <label className="field">توضیح<textarea name="body" required minLength={5} maxLength={1500}/></label>
 <button className="btn" disabled={busy||result.startsWith('شماره')}>ثبت اعتراض</button>
 <output>{result}</output><Link href="/requests">پیگیری درخواست‌ها</Link></form></details></Card>}</>
}

function Dues(){const {buildingId}=useSession();return <AccountPage key={buildingId}/>}
function AccountPage() {
  const { buildingId, roles } = useSession();
  const prefill = useSearchParams().get('amount');
  const [data, setData] = useState<DuesMine | null>(null);
  const [unitPick, setUnitPick] = useState('');
  const [open, setOpen] = useState(!!prefill);
  const [amount, setAmount] = useState(prefill ? (BigInt(prefill) / 10n).toString() : '');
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

  const unit = data?.units.find((u) => u.id === unitPick) ?? data?.units[0];
  const owed = unit ? BigInt(unit.owedRial) : 0n;
  const amountRial = tomanToRial(amount);
  const report = () => {
    if (!unit || !amountRial) return;
    setBusy(true); setError(null); setOk(null);
    api(`/buildings/${buildingId}/dues/report`, { json: { unitId: unit.id, amountRial, bankReference: ref.trim(), paidOn: new Date(`${tehranDay(-day)}T12:00:00+03:30`).toISOString(), ...(receipt ? { receipt: { mime: receipt.mime, dataBase64: receipt.dataBase64 } } : {}) } })
      .then(() => { setOk('گزارش واریز ثبت شد. حسابدار با صورت‌حساب بانک تطبیق می‌دهد و نتیجه را در اعلان‌ها می‌بینید.'); setOpen(false); setAmount(''); setRef(''); setReceipt(null); load(); })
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

  if (data && !data.units.length) return <><TopBar title="حساب واحد" back="/home" /><main className="screen"><Card><p style={{ margin: 0 }}>این بخش برای ساکنان واحدهاست.</p></Card></main></>;
  const last = cert ?? data?.clearances.find((c) => c.valid && c.unit === unit?.number) ?? null;

  return (
    <>
      <TopBar title="حساب واحد" sub={unit ? `واحد ${faDigits(unit.number)}` : undefined} back="/statements" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {data && data.units.length > 1 ? <div className="filters" role="group" aria-label="واحد">{data.units.map((u) => <button key={u.id} type="button" aria-pressed={u.id === unit?.id} onClick={() => setUnitPick(u.id)}>واحد {faDigits(u.number)}</button>)}</div> : null}

        {!data || !unit ? <Skeleton h={160} /> : (
          <Card className="royal">
            <Eyebrow brand="حساب">مانده از روی دفتر</Eyebrow>
            {owed > 0n ? <><Amount rial={owed.toString()} size="hero" /><span className="lbl">بدهکار؛ با هر پرداخت تأییدشده همین‌جا کم می‌شود.</span></> : owed < 0n ? <><Amount rial={(-owed).toString()} size="hero" /><span className="lbl">بستانکار؛ از شارژ ماه‌های بعد کم می‌شود.</span></> : <><b className="poll-q">تسویه</b><span className="lbl">این واحد هیچ بدهی‌ای ندارد.</span></>}
            {!open ? <button className="btn" type="button" onClick={() => setOpen(true)}>واریز کرده‌ام: گزارش واریز</button> : null}
          </Card>
        )}

        {process.env.NEXT_PUBLIC_FINANCE_V2==='true'&&unit&&data&&buildingId&&!open&&<UnitHistory key={unit.id} data={data} id={unit.id} building={buildingId}/>}
        {open && unit ? (
          <Card className="sheet">
            <form className="form" onSubmit={(e) => { e.preventDefault(); report(); }}>
              <span className="lbl cardh">گزارش واریز</span>
              <div className="field num"><label htmlFor="amt">مبلغ (تومان)</label><input id="amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />{amountRial ? <span className="hint">{toman(amountRial)} تومان</span> : amount ? <span className="hint" style={{ color: 'var(--crit)' }}>فقط رقم، به تومان</span> : null}</div>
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
              <div className="grid2"><button className="btn sec" type="button" onClick={() => setOpen(false)}>انصراف</button><button className="btn" type="submit" disabled={busy || !amountRial || ref.trim().length < 4}>ثبت گزارش</button></div>
              <p className="lbl" style={{ margin: 0 }}>تا حسابدار تطبیق ندهد چیزی در دفتر ثبت نمی‌شود. اگر تأیید نشود، دلیلش را در اعلان‌ها می‌بینید.</p>
            </form>
          </Card>
        ) : null}

        <Card>
          <span className="lbl cardh">پرداخت‌ها</span>
          <div className="list">
            {!data ? <Skeleton h={56} n={2} /> : data.payments.filter((p) => p.unit === unit?.number).length === 0 ? <p className="lbl" style={{ margin: 0 }}>هنوز پرداختی ثبت نشده است.</p> : data.payments.filter((p) => p.unit === unit?.number).map((p) => (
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
