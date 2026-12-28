'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Card, Row, ErrorNote } from '@/components/ui';

type Snapshot = { funds: Record<string,string>; trial: {fund:string;account:string;debit:string;credit:string}[]; units:{netRial:string}[] };
type Item = {externalId:string;reference:string;amount:string;status:string;candidates:string[]};
const label:Record<string,string> = {OPERATING:'جاری',RESERVE:'ذخیره',SPECIAL:'اختصاصی',MATCHED:'تأیید شده',REVERSED:'برگشتی',EXCEPTION:'نیاز به بررسی',SUGGESTED:'پیشنهاد تطبیق',bank:'بانک',charges:'شارژ',receivable:'مطالبات'};
const money=(n:string|bigint)=>BigInt(n).toLocaleString('fa-IR')+' ریال';

export function FinanceDesk({id,write,bank}:{id:string;write:boolean;bank:boolean}){
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [items,setItems]=useState<Item[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [hint,setHint]=useState('');
  const [filter,setFilter]=useState('');
  const [view,setView]=useState(0);
  const base='/buildings/'+id+'/finance';
  async function load(task?:()=>Promise<string>){
    setBusy(true);setError('');setHint('');
    try {
      if(task) setHint(await task());
      const [s,r]=await Promise.all([api<Snapshot>(base+'/summary'),bank?api<Item[]>(base+'/reconciliation'):Promise.resolve([])]);
      setSnapshot(s);setItems(r);
    }catch(e){setError(e instanceof Error?e.message:'دریافت اطلاعات ناموفق بود');setSnapshot(undefined);setItems([]);}
    finally{setBusy(false);}
  }
  async function upload(file:File){
    if(file.size>150000) throw Error('اندازه فایل بیش از حد مجاز است');
    const rows=(await file.text()).trim().split(/\r?\n/).map(line=>{
      const cols=line.split(',').map(x=>x.trim());
      if(cols.length!==3) throw Error('سه ستون را بررسی کنید');
      const [externalId,reference,amount]=cols;
      return {externalId,reference,amount};
    });
    const result=await api<{added:number;duplicates:number}>(base+'/statement-imports',{json:{rows}});
    return 'تازه '+result.added.toLocaleString('fa-IR')+' · تکراری '+result.duplicates.toLocaleString('fa-IR');
  }
  return <Card>
    <button className="btn sec" type="button" disabled={busy} onClick={()=>snapshot?setSnapshot(undefined):void load()}>{busy?'در حال بررسی…':snapshot?'بستن میز مالی':'میز مالی ساختمان'}</button>
    {error && <ErrorNote message={error}/>}
    <span role="status">{hint}</span>
    {snapshot && <>
      <div className="row">{['صندوق‌ها','تراز',...(bank?['تطبیق']:[])].map((x,i)=><button type="button" className={view===i?'btn':'btn sec'} key={x} onClick={()=>setView(i)}>{x}</button>)}</div>
      {view===0 && <>
        {Object.entries(snapshot.funds).map(([k,v])=><Row key={k} title={label[k]??k} sub={money(v)}/>)}
        <Row title="مطالبات خالص واحدهای بدهکار" sub={money(snapshot.units.reduce((a,x)=>a+(BigInt(x.netRial)>0n?BigInt(x.netRial):0n),0n))}/>
      </>}
      {view===1 && snapshot.trial.map(r=><Row key={r.fund+':'+r.account} title={(label[r.fund]??r.fund)+' · '+(label[r.account]??r.account)} sub={'بدهکار '+money(r.debit)+' · بستانکار '+money(r.credit)}/>)}
      {view===2 && <>
        {write && <label className="field">فایل CSV بدون سرستون، حداکثر ۵۰۰ ردیف · شناسه یکتا، کد پیگیری، مبلغ ریالی با ارقام لاتین
          <input type="file" accept=".csv" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file) void load(()=>upload(file));}}/></label>}
        <select aria-label="وضعیت تطبیق" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">همه</option>{['SUGGESTED','MATCHED','EXCEPTION','REVERSED'].map(k=><option key={k} value={k}>{label[k]}</option>)}</select>
        {!items.some(x=>!filter||x.status===filter)&&<p>تراکنشی در این وضعیت نیست.</p>}
        {items.filter(x=>!filter||x.status===filter).map(x=><div key={x.externalId}><Row title={x.externalId+' · '+label[x.status]} sub={money(x.amount)+' · پیگیری '+(x.reference||'نامشخص')}/>
          {write && x.status==='SUGGESTED' && <button className="btn sec" type="button" disabled={busy} onClick={()=>{if(window.confirm('مبلغ و کد پیگیری یکسان است. تطبیق با دریافت '+x.candidates[0]+' تأیید شود؟')) void load(async()=>{await api(base+'/reconciliation/'+encodeURIComponent(x.externalId)+'/confirm',{json:{paymentId:x.candidates[0]}});return 'تطبیق ثبت شد';});}}>بررسی دریافت پیشنهادی</button>}
        </div>)}
      </>}
      <button type="button" className="btn sec" disabled={busy} onClick={()=>void load()}>به‌روزرسانی</button>
    </>}
  </Card>;
}
