'use client';
import {useState} from 'react';
import Link from 'next/link';
import {TopBar} from '@/components/Shell';
import {useLoad,date,msg} from '@/components/ServiceHub';
import {useSession} from '@/lib/session';
import {api,type DuesMine} from '@/lib/api';
import {faDigits} from '@/lib/format';
type Order={id:string;kind:string;status:string;amount:string;reward:string;spent:string;createdAt:string;unitId:string};
type Balance={paid:Record<string,string>;cash:string;bonus:string;earned:string;rows:Order[]};
const title:Record<string,string>={TOPUP:'شارژ',PAY:'پرداخت',EARLY:'تسویه زودهنگام',SUCCESS:'موفق',FAILED:'ناموفق',CANCELLED:'لغو شده',PENDING:'در انتظار'};
const money=(s:string)=>BigInt(s)%10n===0n?(BigInt(s)/10n).toLocaleString('fa-IR')+' تومان':BigInt(s).toLocaleString('fa-IR')+' ریال';
export default function Wallet(){
 const {buildingId,unit}=useSession();
 return <><TopBar title="کیف پول آزمایشی" sub={unit?'واحد '+faDigits(unit.number):''} back="/home"/>
 <main className="screen hub">{unit&&buildingId?<Account key={buildingId+unit.id} id={unit.id} url={'/buildings/'+buildingId+'/services/wallet'}/>:<Link href="/profile">انتخاب واحد</Link>}</main></>
}
function Account({url,id}:{url:string;id:string}){
 const {data,error,refresh}=useLoad<Balance>(url);
 const account=useLoad<DuesMine>(url.replace('/services/wallet','/dues/mine'));
 const active=account.data?.units.find(u=>u.id===id);
 const due=BigInt(active?.owedRial??'0')-BigInt(data?.paid[id]??'0');
 const [kind,choose]=useState(''),[amount,setAmount]=useState(''),[order,select]=useState(''),[busy,set]=useState(false),[message,say]=useState(''),[key,token]=useState('');
 async function send(outcome?:string){
  if(busy)return;
  set(true);say('');
  try{
   const r=await api<{id:string;status:string}>(url,{json:outcome?{orderId:order,outcome}:{kind,unitId:id,amount:amount+'0',clientKey:key}});
   choose('');setAmount('');select(r.status==='PENDING'?r.id:'');
   if(outcome&&r.status==='PENDING')say('تأیید بانک نرسیده است. شارژ دوباره نکنید؛ نتیجه را از گردش کیف پول بررسی کنید.');
   if(r.status!=='PENDING')say('نتیجهٔ آزمایشی · '+title[r.status]+' · پیگیری '+r.id.slice(-10)+(r.status==='SUCCESS'?'':' · موجودی تغییر نکرد'));
   refresh();
  }catch(e){say(msg(e))}finally{set(false)}
 }
 return <><div className="banner warn">تمرینی است. پول واقعی جابه‌جا نمی‌شود و بدهی ساختمان تغییر نمی‌کند.</div>
 {error&&<p role="alert">{error}</p>}{message&&<p className="card" role="status">{message}</p>}
 {data&&<section className="card"><b>موجودی تمرینی من در این ساختمان</b><strong style={{fontSize:'1.45rem'}}>{money(data.cash)}</strong>
 <div className="metric">اعتبار هدیه<b>{money(data.bonus)}</b></div>
 <label>پاداش کسب‌شده · {money(data.earned)} از سقف ۵۰٬۰۰۰ تومان<progress max="500000" value={data.earned}/></label>
 <small>۱٪ شارژ و ۲٪ بخش نقدی تسویهٔ کامل پیش از اولین سررسید باز. اعتبار هدیه اول مصرف می‌شود و خودش پاداش ندارد.</small></section>}
 {order?<section className="card"><b>شبیه‌ساز بازگشت از بانک</b><p>{data?.rows.find(r=>r.id===order)?money(data.rows.find(r=>r.id===order)!.amount):'دریافت مبلغ…'}</p>
 {['SUCCESS','FAILED','CANCELLED','PENDING'].map(s=><button key={s} disabled={busy} className={'btn '+(s==='SUCCESS'?'':'sec')} onClick={()=>send(s)}>آزمایش · {title[s]}</button>)}<button className="btn sec" onClick={()=>select('')}>بازگشت به کیف پول</button></section>:kind?<section className="card">
 {kind==='PAY'&&active&&<><b>ماندهٔ تمرینی واحد · {money(String(due>0n?due:0n))}</b>
 {due>0n&&due%10n===0n&&<button className="btn sec" onClick={()=>{setAmount(String(due/10n));token(crypto.randomUUID())}}>انتخاب کل بدهی</button>}</>}
 <label>{title[kind]} آزمایشی به تومان<input inputMode="numeric" maxLength={11} value={amount} onChange={e=>{const raw=e.target.value.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16)).replace(/[٬, ]/g,'');if(!/^\d*$/.test(raw))return;setAmount(raw);token(crypto.randomUUID())}}/></label>
 <b>{money(amount+'0')}</b><button className="btn" disabled={!amount||busy||BigInt(amount||'0')===0n} onClick={()=>send()}>{kind==='PAY'?'تأیید پرداخت آزمایشی':'ورود به شبیه‌ساز بانک'}</button>
 <button disabled={busy} className="btn sec" onClick={()=>{choose('');setAmount('')}}>انصراف</button></section>:<>
 <button className="btn" onClick={()=>choose('TOPUP')}>شارژ آزمایشی کیف پول</button>
 <button className="btn sec" onClick={()=>choose('PAY')}>تمرین پرداخت بدهی واحد</button></>}
 {!kind&&!order&&data&&<details className="card"><summary>گردش کیف پول · ۳۰ عملیات اخیر</summary>{data.rows.map(r=><article key={r.id}><b>{title[r.kind]} · {title[r.status]}</b><p>{money(r.amount)} · پاداش {money(r.reward)} · مصرف هدیه {money(r.spent)}</p><small>{date(r.createdAt)} · {r.id.slice(-10)}</small>{r.status==='PENDING'&&<button className="btn sec" onClick={()=>select(r.id)}>ادامهٔ آزمایش</button>}</article>)}</details>}
 <Link className="btn sec" href="/dues">حساب واقعی و ثبت رسید واریز</Link></>
}
