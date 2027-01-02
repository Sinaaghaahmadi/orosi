'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useSession} from '@/lib/session';
import {TopBar,Info,PushSettings} from './Shell';
import {useLoad,date,msg} from './ServiceHub';
import {api} from '@/lib/api';
import {faDigits,ROLE_FA} from '@/lib/format';

const names:Record<string,string>={NAME:'نام و نام خانوادگی',PHONE:'شمارهٔ همراه',ROLE:'سمت'};
const states:Record<string,string>={OPEN:'منتظر مدیر',APPLIED:'تأیید و اعمال شد',VERIFY:'تأیید مدیر · تأیید شماره مانده',REJECTED:'رد شد',CANCELLED:'لغو شد'};
type Change={id:string;kind:string;person:string;userId:string;manager:string;unit:string;building:string;previous:string;proposed:string;createdAt:string;updatedAt:string;status:string;note:string};
function label(item:Change,s:string){return item.kind==='ROLE'?ROLE_FA[s]:item.kind==='PHONE'?faDigits(s):s}
export function FontSize(){
 const [size,set]=useState('100');
 useEffect(()=>{const current=document.documentElement.style.fontSize.replace('%','');if(current)queueMicrotask(()=>set(current))},[]);
 return <section className="card"><b>اندازهٔ نوشته‌ها</b><div className="sizeRow" role="group" aria-label="اندازهٔ نوشته‌ها">
 {['100','112','125','140'].map((n,i)=><button type="button" key={n} aria-pressed={size===n} onClick={()=>{
  set(n);document.documentElement.style.fontSize=n+'%';
  try{localStorage.setItem('orosi-size',n)}catch{/* private browsing */}
 }}>{size===n?'✓ ':''}{['معمولی','کمی بزرگ','بزرگ','خیلی بزرگ'][i]}</button>)}
 </div></section>
}
export function WalletSummary({building}:{building:string}){
 const {data,error}=useLoad<{cash:string;bonus:string}>('/buildings/'+building+'/services/wallet/summary');
 const amount=(n:string)=>BigInt(n)%10n===0n?(BigInt(n)/10n).toLocaleString('fa-IR')+' تومان':BigInt(n).toLocaleString('fa-IR')+' ریال';
 return <Link href="/wallet" className="walletLine"><span>کیف پول آزمایشی ‹</span>
 <b>{data?amount(data.cash):error?'مشاهدهٔ حساب':'در حال دریافت…'}</b>
 {data&&<small>پاداش قابل استفاده · {amount(data.bonus)}</small>}</Link>
}
export function Activity({building}:{building?:string}){
 const {data,error,refresh}=useLoad<Change[]>('/platform/profile-changes'+(building?'/'+building:''),true);
 return <details className="card hub" onToggle={e=>{if(e.currentTarget.open)refresh()}}><summary>تغییرات پروفایل · {data?faDigits(data.length):'…'}</summary>
 {error&&<p>{error}</p>}{data?.length===0&&<p>تغییری ثبت نشده است.</p>}
 {data?.map(item=><RecordCard key={item.id} item={item}/>)}</details>
}
function RecordCard({item:r}:{item:Change}){
 return <article><b>{r.person||'عضو'} · {r.building}{r.unit?' · واحد '+faDigits(r.unit):''}</b>
 <span>{names[r.kind]} · <bdi>{label(r,r.previous)||'تعیین نشده'}</bdi> به <bdi>{label(r,r.proposed)}</bdi></span>
 <small>{states[r.status]}{r.manager?' · '+r.manager:''} · {date(r.updatedAt)}</small>{r.note&&<p>{r.note}</p>}</article>
}
export function ChangePage({review=false}:{review?:boolean}){
 const {buildingId,me}=useSession();
 return <><TopBar title={review?'بررسی تغییرات':'درخواست تغییر'} back={review?'/console':'/profile'}/>
 <main className="screen hub">{buildingId&&me&&<Panel key={buildingId} building={buildingId} review={review}/>}</main></>
}
function Panel({building,review}:{building:string;review:boolean}){
 const {me,refresh:reload}=useSession();
 const memberships=me!.memberships.filter(m=>m.building.id===building);
 const root='/buildings/'+building+'/changes';
 const {data,error,refresh}=useLoad<Change[]>(root+(review?'/queue':''));
 const [kind,choose]=useState(''),[role,target]=useState(''),[member,select]=useState(memberships[0]?.id??'');
 const active=memberships.find(m=>m.id===member);
 const [notice,say]=useState(''),[busy,set]=useState(false),[codeFor,ask]=useState(''),[updated,stamp]=useState('');
 async function send(path:string,json:Record<string,unknown>){
  if(busy)return;
  set(true);say('');
  try{
   const result=await api<{practice?:string}>(root+path,{json});
   if(path==='/phone'&&!json.code){ask(String(json.id));say(result.practice?'کد تمرینی · '+result.practice:'کد به شمارهٔ جدید ارسال شد')}
   else if(path==='/phone'){window.location.assign('/app/');return}
   else{choose('');stamp(path);say(path==='/review'?'نتیجه ثبت و به صندوق درخواست‌دهنده ارسال شد.':path==='/cancel'?'درخواست لغو شد.':'برای مدیر ساختمان ارسال شد.');refresh();void reload()}
  }catch(e){say(msg(e))}finally{set(false)}
 }
 return <>
 <b>{active?.building.name}</b>
 {error&&<p role="alert">{error}</p>}
 {notice&&<p role="status" className="banner">{notice}</p>}
 {!review&&!kind&&<section className="card">{Object.keys(names).map(k=><button className="metric" key={k} onClick={()=>{choose(k);target('');say('')}}>تغییر {names[k]} ‹</button>)}</section>}
 {kind&&<form className="card" onSubmit={e=>{e.preventDefault();void send('',{...Object.fromEntries(new FormData(e.currentTarget)),kind,memberId:member})}}>
 <div>تغییر {names[kind]}<Info text={kind==='ROLE'?'سمت انتخابی فقط در همین ساختمان جایگزین می‌شود.':'نام و شماره برای کل حساب شما تغییر می‌کند.'}/></div>
 {kind==='ROLE'?<>
 <label>سمت فعلی<select value={member} onChange={e=>{select(e.target.value);target('')}}>{memberships.map(m=><option key={m.id} value={m.id}>{ROLE_FA[m.role]} {m.unit?'· '+faDigits(m.unit.number):''}</option>)}</select></label>
 <label>سمت جدید<select name="proposed" value={role} required onChange={e=>target(e.target.value)}><option value="">انتخاب کنید</option>{Object.entries(ROLE_FA).filter(([k])=>k!=='ADMIN'&&k!==active?.role).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 {!active?.unit&&['OWNER','TENANT','PROXY'].includes(role)&&<label>شمارهٔ واحد<input name="unit" required/></label>}
 </>:<label>{names[kind]} جدید<input name="proposed" dir={kind==='PHONE'?'ltr':'rtl'} type={kind==='PHONE'?'tel':'text'} maxLength={80} minLength={2} required/></label>}
 {kind==='PHONE'&&process.env.NEXT_PUBLIC_OROSI_LAB==='yes'&&<small>فقط شمارهٔ ساختگی با شروع ۰۹۹۹۹۹ وارد کنید.</small>}
 <button className="btn" disabled={busy}>ارسال برای مدیر</button><button type="button" className="btn sec" onClick={()=>choose('')}>انصراف</button>
 </form>}
 {!kind&&<><b>{review?'درخواست‌های ساختمان':'پیگیری درخواست‌های من'}</b>
 {!review&&(updated===''&&notice||data?.some(r=>r.status==='APPLIED'||r.status==='VERIFY'))&&<PushSettings profile/>}
 {data?.length===0&&<p>درخواستی ثبت نشده است.</p>}
 {data?.map(r=><section className="card" key={r.id}><RecordCard item={r}/>
 {review&&r.status==='OPEN'&&r.userId!==me!.id&&<>
 <button disabled={busy} className="btn" onClick={()=>{if(confirm('تغییر '+names[r.kind]+' به '+label(r,r.proposed)+' برای '+(r.person||'عضو')+' تأیید شود؟'))void send('/review',{id:r.id,approve:true})}}>تأیید درخواست</button>
 <details><summary>رد درخواست</summary><form onSubmit={e=>{e.preventDefault();void send('/review',{id:r.id,approve:false,note:new FormData(e.currentTarget).get('note')})}}><label>دلیل رد<textarea required name="note" maxLength={300}/></label><button disabled={busy} className="btn sec">ثبت دلیل و رد</button></form></details></>}
 {!review&&r.status==='VERIFY'&&<>
 <button className="btn" disabled={busy} onClick={()=>send('/phone',{id:r.id})}>دریافت کد شمارهٔ جدید</button>
 {codeFor===r.id&&<form onSubmit={e=>{e.preventDefault();void send('/phone',{id:r.id,code:new FormData(e.currentTarget).get('code')})}}><label>کد شش رقمی<input name="code" inputMode="numeric" required minLength={6} maxLength={6}/></label><button disabled={busy} className="btn">تأیید و ورود دوباره</button></form>}</>}
 {!review&&['OPEN','VERIFY'].includes(r.status)&&<button className="btn sec" disabled={busy} onClick={()=>send('/cancel',{id:r.id})}>لغو درخواست</button>}</section>)}</>}
 </>
}
