'use client';
import { useEffect, useState } from 'react';
import { Retry } from '@/components/Retry';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, ErrorNote, Row, Skeleton } from '@/components/ui';
import { api, ApiError, type BuildingSummary, type LatticeMonth } from '@/lib/api';
import { ROLE_FA, faDigits, monthName, periodLabel, toman } from '@/lib/format';
import { jalaliMonthLength } from '@/lib/month-length';
import { asciiDigits, tomanToRial } from '@/lib/input';
import { useSession } from '@/lib/session';

interface IssueResult { periodId: string; dueDate: string; units: { unitId: string; number: string; amountRial: string }[] }

type Unit = {id:string;number:string;block:string|null;areaM2:string;_count:{spots:number}};
type Setting = {skip?:boolean;people?:string;parking?:string;owner?:string;reserveOwner?:string};
type Split = {owner:string;tenant:string};
type Preview = {previewId:string;total:string;rows:{number:string;unitId:string;basis:string;operating:string;reserve:string;amountRial:string;operatingSplit:Split|null;reserveSplit:Split|null}[]};
const numberOf=(s:string)=>/^\d+$/.test(asciiDigits(s))?Number(asciiDigits(s)):-1;
const amount=(s:string)=>toman(s)+' تومان';
/** MP-03 Issue the month's charge: operating total shared by area, reserve contribution equal per unit. Manager only. */
export default function ChargesPage() {
  const {buildingId}=useSession();
  return <StaffGate roles={['MANAGER']} title="صدور شارژ ماهانه"><IssueCharges key={buildingId} /></StaffGate>;
}

function IssueCharges() {
  const { buildingId, roles } = useSession();
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [target, setTarget] = useState<{ year: number; month: number } | null>(null);
  const [operating, setOperating] = useState('');
  const [reserve, setReserve] = useState('0');
  const [dueDay, setDueDay] = useState('15');
  const [preview,setPreview]=useState<Preview|null>(null);
  const [units,setUnits]=useState<Unit[]>([]);
  const [method,methodSet]=useState('area');
  const [ratio,ratioSet]=useState('50');
  const [block,blockSet]=useState('');
  const [query,find]=useState('');
  const [settings,change]=useState<Record<string,Setting>>({});
  const [globalOwner,ownerSet]=useState('');
  const [globalReserve,reserveSet]=useState('');
  const [limit,more]=useState(20);
  const edit=(id:string,patch:Setting)=>{setPreview(null);change(prev=>({...prev,[id]:{...prev[id],...patch}}))};
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<IssueResult | null>(null);

  useEffect(() => {
    if (!buildingId) return;
    api<Unit[]>('/buildings/'+buildingId+'/charges/units').then(setUnits).catch(e=>setError(e.message));
    api<BuildingSummary>(`/buildings/${buildingId}`)
      .then(async (s) => {
        setSummary(s);
        // the month to charge: the open month, else the month after the latest closed one, else the current month
        if (s.openPeriod) return setTarget({ year: s.openPeriod.year, month: s.openPeriod.month });
        if (s.latestClosed) {
          const { year, month } = s.latestClosed;
          return setTarget(month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 });
        }
        const l = await api<{ year: number; months: LatticeMonth[] }>(`/buildings/${buildingId}/periods`);
        const now = l.months.filter((m) => m.state !== 'future').at(-1) ?? l.months[0];
        setTarget({ year: now.year, month: now.month });
      })
      .catch((e) => setError(e.message));
  }, [buildingId]);

  const operatingRial = tomanToRial(operating, {allowZero:true});
  const reserveRial = tomanToRial(reserve, { allowZero: true });
  const maxDay = target ? jalaliMonthLength(target.year + Number(target.month === 12), target.month % 12 + 1) : 31;
  const day = /^[0-9۰-۹٠-٩]{1,2}$/.test(dueDay.trim()) ? Number(asciiDigits(dueDay)) : NaN;
  const dayOk = Number.isInteger(day) && day >= 1 && day <= maxDay;
  const group=units.filter(u=>!block||u.block===block);
  const selected=group.filter(u=>!settings[u.id]?.skip);
  const filtered=group.filter(u=>asciiDigits(u.number).toUpperCase().includes(asciiDigits(query).toUpperCase()));
  const weighted=['people','parking','mixed'].includes(method);
  const countKey=method==='parking'?'parking':'people';
  const countOf=(u:Unit)=>settings[u.id]?.[countKey]??(method==='parking'?String(u._count.spots):'');
  const [bulk,setBulk]=useState('');
  const shares=selected.map(u=>{
    const row=settings[u.id]??{};
    const owner=row.owner??globalOwner, reserveOwner=row.reserveOwner??globalReserve;
    return {unitId:u.id,count:weighted?numberOf(countOf(u)):0,
      owner:owner===''?undefined:numberOf(owner),reserveOwner:reserveOwner===''?undefined:numberOf(reserveOwner)};
  });
  const badCount=shares.some(u=>u.count<0||u.count>10000);
  const badSplit=shares.some(u=>[u.owner,u.reserveOwner].some(n=>n!==undefined&&(n<0||n>100)));
  const badRatio=method==='mixed'&&(numberOf(ratio)<1||numberOf(ratio)>99);
  const reserveTotal=reserveRial?String(BigInt(reserveRial)*BigInt(selected.length)):null;
  const valid=!!operatingRial&&!!reserveRial&&(BigInt(operatingRial)+BigInt(reserveRial)>0n)&&dayOk&&!!target&&selected.length>0&&!badCount&&!badSplit&&!badRatio;
  const nextMonth = target ? (target.month === 12 ? 1 : target.month + 1) : null;

  const issue = async (post=false) => {
    if (!valid || busy || !buildingId || !target || !operatingRial || !reserveRial) return;
    setBusy(true); setError(null);
    try {
      const json={...target,operatingTotalRial:operatingRial,reservePerUnitRial:reserveRial,dueDay:day,method,shares,areaPercent:method==='mixed'?numberOf(ratio):undefined};
      if(!post){
        setPreview(await api<Preview>('/buildings/'+buildingId+'/charges/preview',{json}));
        return;
      }
      if(!preview)return;
      const r=await api<IssueResult>('/buildings/'+buildingId+'/charges',{json:{...json,previewId:preview.previewId}});
      setDone(r); setPreview(null);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); setPreview(null); }
    finally { setBusy(false); }
  };

  if (done && target) {
    const total = done.units.reduce((a, u) => a + BigInt(u.amountRial), 0n).toString();
    return (
      <>
        <TopBar title="صدور شارژ ماهانه" back="/console" />
        <main className="screen financeDesk">
          <div className="banner ok" role="status">شارژ {periodLabel(target.year, target.month)} برای {faDigits(done.units.length)} واحد صادر شد.</div>
          <Card><span className="lbl cardh">جمع شارژ</span><Amount rial={total} size="title" /></Card>
          <Card><span className="lbl cardh">سهم هر واحد</span><div className="list">{done.units.map((u) => <Row key={u.unitId} title={`واحد ${faDigits(u.number)}`} trailing={<Amount rial={u.amountRial} size="table" />} />)}</div></Card>
        </main>
      </>
    );
  }

  return (
    <>
      <TopBar title="صدور شارژ ماهانه" sub={summary?.name} back="/console" />
      <main className="screen financeDesk">
        {error ? (!summary || !target) ? <Retry message={error} retry={() => window.location.reload()} /> : <ErrorNote message={error} /> : null}
        {!summary || !target ? error ? null : <Skeleton h={300} /> : (
          <Card className="form">
            <strong>{summary.name} · {roles.map(r => ROLE_FA[r]).join('، ')}</strong>
            <span className="lbl cardh">شارژ {periodLabel(target.year, target.month)} · {faDigits(summary.unitCount)} واحد</span>
            {summary.unitCount === 0 ? <div className="banner info">ساختمان هنوز واحدی ندارد. ابتدا از «واحدها و افراد» واحد اضافه کنید.</div> : null}
            <fieldset disabled={busy} style={{border:0,minWidth:0,padding:0,display:'grid',gap:12}} onChange={()=>setPreview(null)}>
              <label className="field">روش تقسیم هزینه‌های جاری
                <select value={method} onChange={e=>{methodSet(e.target.value);setBulk('')}}>
                  <option value="area">متراژ</option><option value="equal">مساوی</option><option value="people">تعداد نفرات</option><option value="parking">تعداد پارکینگ</option><option value="mixed">ترکیب متراژ و نفرات</option>
                </select>
              </label>
              {method==='mixed'&&<label className="field">درصد متراژ (باقی بر اساس نفرات)<input inputMode="numeric" value={ratio} onChange={e=>ratioSet(e.target.value)}/>{badRatio&&'بین ۱ تا ۹۹ وارد کنید.'}</label>}
              {units.some(u=>u.block)&&<label className="field">محدودهٔ صدور<select value={block} onChange={e=>{blockSet(e.target.value);find('')}}><option value="">همهٔ بلوک‌ها</option>{[...new Set(units.map(u=>u.block))].map(b=>b&&<option key={b}>{b}</option>)}</select></label>}
              <details>
                <summary>سهم مالک و مستأجر طبق توافق</summary>
                <p className="lbl">درصد مالک را وارد کنید. باقی‌مانده برای مستأجر است. خالی یعنی بدون تفکیک. سهم مالک به تومان پایین گرد می‌شود.</p>
                <label className="field">درصد مالک از جاری<input inputMode="numeric" value={globalOwner} onChange={e=>ownerSet(e.target.value)}/></label>
                <label className="field">درصد مالک از ذخیره<input inputMode="numeric" value={globalReserve} onChange={e=>reserveSet(e.target.value)}/></label>
              </details>
              <details open={weighted||undefined}>
                <summary>انتخاب و استثنای واحدها · {faDigits(selected.length)} واحد منتخب</summary>
                <label className="field">جست‌وجوی واحد<input value={query} onChange={e=>{find(e.target.value);more(20)}}/></label>
                <div style={{display:'flex',gap:8}}>{[false,true].map(skip=><button key={String(skip)} className="btn sec" type="button" onClick={()=>{
                  const updated={...settings};for(const u of filtered)updated[u.id]={...updated[u.id],skip};change(updated);setPreview(null)
                }}>{skip?'حذف از شارژ':'انتخاب'} {faDigits(filtered.length)} نتیجه</button>)}</div>
                {weighted&&<>
                  {method==='parking'&&<p className="lbl">تعداد اولیه از پارکینگ‌های فعال اختصاصی هر واحد خوانده می‌شود. پیش از صدور آن را بررسی کنید.</p>}
                  <label className="field">تعداد مشترک برای همهٔ نتایج جست‌وجو<input inputMode="numeric" value={bulk} onChange={e=>setBulk(e.target.value)}/></label>
                  <button type="button" className="btn sec" disabled={numberOf(bulk)<0||numberOf(bulk)>10000} onClick={()=>{
                    const updated={...settings};
                    for(const u of filtered)if(!updated[u.id]?.skip)updated[u.id]={...updated[u.id],[countKey]:bulk};
                    change(updated);setPreview(null);
                  }}>اعمال به {faDigits(filtered.filter(u=>!settings[u.id]?.skip).length)} واحد منتخب در نتایج</button>
                </>}
                {filtered.slice(0,limit).map(u=>{
                  const row=settings[u.id]??{};
                  return <div key={u.id} style={{paddingBlock:10,borderBottom:'1px solid #8885'}}>
                    <label><input type="checkbox" checked={!row.skip} onChange={e=>edit(u.id,{skip:!e.target.checked})}/> واحد {faDigits(u.number)} · {faDigits(u.areaM2)} متر</label>
                    {!row.skip&&weighted&&<label className="field">{method==='parking'?'تعداد پارکینگ':'تعداد نفرات'}<input inputMode="numeric" value={countOf(u)} onChange={e=>edit(u.id,{[countKey]:e.target.value})}/></label>}
                    {!row.skip&&<details><summary>درصد اختصاصی مالک</summary>
                      <label className="field">جاری<input inputMode="numeric" placeholder={globalOwner||'بدون تفکیک'} value={row.owner??''} onChange={e=>edit(u.id,{owner:e.target.value||undefined})}/></label>
                      <label className="field">ذخیره<input inputMode="numeric" placeholder={globalReserve||'بدون تفکیک'} value={row.reserveOwner??''} onChange={e=>edit(u.id,{reserveOwner:e.target.value||undefined})}/></label>
                    </details>}
                  </div>
                })}
                {filtered.length>limit&&<button type="button" className="btn sec" onClick={()=>more(limit+30)}>واحدهای بیشتر</button>}
              </details>
              {badCount&&<span role="status">تعداد همهٔ واحدهای منتخب را وارد کنید. برای واحد خالی صفر بگذارید.</span>}
              {badSplit&&<span role="alert">درصد مالک باید بین صفر و صد باشد.</span>}
            </fieldset>
            <div className="field num">
              <label htmlFor="op">جمع هزینه‌های جاری این ماه (تومان)</label>
              <input id="op" inputMode="numeric" value={operating} disabled={busy} onChange={(e) => { setPreview(null); setOperating(e.target.value); }} placeholder="مثلاً ۲۵۰۰۰۰۰۰۰" />
              <span className="hint">بین واحدهای منتخب تقسیم می‌شود.{operatingRial ? ` ${toman(operatingRial)} تومان` : ''}</span>
            </div>
            <div className="field num">
              <label htmlFor="rs">سهم صندوق ذخیره برای هر واحد (تومان)</label>
              <input id="rs" inputMode="numeric" value={reserve} disabled={busy} onChange={(e) => { setPreview(null); setReserve(e.target.value); }} />
              <span className="hint">برای هر واحد منتخب یکسان است.{reserveTotal && reserveTotal !== '0' ? ` جمع: ${toman(reserveTotal)} تومان` : ''}</span>
            </div>
            <div className="field num">
              <label htmlFor="due">مهلت پرداخت: روز چندم {nextMonth ? monthName(nextMonth) : 'ماه بعد'}</label>
              <input id="due" inputMode="numeric" value={dueDay} disabled={busy} onChange={(e) => { setPreview(null); setDueDay(e.target.value); }} />
              <span className="hint">صورت‌حساب هنگام بستن ماه صادر می‌شود و تا پایان این روز در مهلت است.</span>
            </div>
            {operating && !operatingRial ? <div className="banner crit">مبلغ را به تومان و فقط با رقم وارد کنید.</div> : null}
            {!dayOk ? <div className="banner crit">روز مهلت باید عددی از ۱ تا {faDigits(maxDay)} باشد.</div> : null}
            {!preview ? (
              <button className="btn" type="button" disabled={!valid || busy} onClick={() => void issue()}>{busy ? "محاسبه…" : "بررسی و صدور"}</button>
            ) : (
              <Card className="sunk">
                <strong>جمع پیش‌نمایش · {amount(preview.total)}</strong>
                <p className="lbl">این صدور، سهم کل دوره را ثبت می‌کند. برای واحدهای حذف‌شده یا با مبلغ صفر سندی صادر نمی‌شود و صدور مجدد همین ماه ممکن نیست.</p>
                <div style={{maxHeight:320,overflowY:'auto'}}>
                  {preview.rows.map(r=><details key={r.unitId} style={{paddingBlock:8}}>
                    <summary>واحد {faDigits(r.number)} · {amount(r.amountRial)}</summary>
                    <p>{faDigits(r.basis)}</p>
                    <p>جاری {amount(r.operating)} · ذخیره {amount(r.reserve)}</p>
                    {[r.operatingSplit,r.reserveSplit].map((split,i)=>split&&<p key={i}>{i?'ذخیره':'جاری'} · مالک {amount(split.owner)} · مستأجر {amount(split.tenant)}</p>)}
                  </details>)}
                </div>
                <b>{summary.name} · صدور شارژ {periodLabel(target.year, target.month)} برگشت‌پذیر نیست.</b>
                <span className="lbl">برای هر واحد یک سند شارژ در دفتر ثبت می‌شود. اصلاح بعدی فقط با سند معکوس ممکن است و هر ماه فقط یک بار شارژ صادر می‌شود.</span>
                <button className="btn sec" type="button" autoFocus onClick={() => setPreview(null)}>انصراف</button>
                <button className="btn" type="button" disabled={busy || !valid} onClick={() => void issue(true)}>{busy ? '…' : 'صدور شارژ'}</button>
              </Card>
            )}
          </Card>
        )}
      </main>
    </>
  );
}
