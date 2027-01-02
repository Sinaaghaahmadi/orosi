'use client';
import {useEffect,useState} from 'react';
import {api, type Statement} from '@/lib/api';
import {useSession} from '@/lib/session';
import {TopBar} from './Shell';
import {faDigits} from '@/lib/format';
import Link from 'next/link';

export type Ticket={id:string;subject:string;destination:string;status:string;mine?:boolean;building?:string};
type Line={id:string;body:string;label:string;createdAt:string};
const destinations:Record<string,string>={PLATFORM:'پشتیبانی ارسی',ACCOUNTANT:'حسابداری ساختمان',MANAGER:'مدیریت ساختمان',LOBBY:'میز لابی',TECHNICIAN:'تیم فنی'};
const labels:Record<string,string>={OPEN:'در انتظار پاسخ',ANSWERED:'پاسخ داده شد',CLOSED:'بسته'};
export const date=(s:string)=>new Date(s).toLocaleString('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'});
export const msg=(x:unknown)=>x instanceof Error?x.message:'ارتباط برقرار نشد';
export function useLoad<T>(url:string,admin=false){
 const [state,set]=useState<{url:string;data?:T;error?:string}>({url:''});
 const [count,bump]=useState(0);
 useEffect(()=>{let active=true;
 if(url)api<T>(url,admin?{headers:{'x-orosi-platform':'1'}}:{}).then(data=>{if(active)set({url,data})}).catch(e=>{if(active)set({url,error:msg(e)})});
 return ()=>{active=false};
 },[url,count,admin]);
 return {data:url===state.url?state.data:undefined,error:url===state.url?state.error:undefined,refresh:()=>bump(n=>n+1)};
}
export function Thread({ticket,root,admin=false,done}:{ticket:Ticket;root:string;admin?:boolean;done:()=>void}){
 const {data,error}=useLoad<Line[]>(root+(admin?'/ticket/':'/tickets/')+ticket.id,admin);
 const [busy,set]=useState(false),[err,warn]=useState('');
 async function respond(body:string,close=false){
  if(busy||(close&&!confirm('گفت‌وگو بسته شود؟')))return;
  set(true);
  try{await api(root+'/reply',{headers:admin?{'x-orosi-platform':'1'}:{},json:{id:ticket.id,body,close}});done()}
  catch(e){warn(msg(e))}finally{set(false)}
 }
 return <section className="card hub">
 <b>{ticket.subject}</b><small>مقصد · {destinations[ticket.destination]}</small>
 {data?.map(l=><article key={l.id}><small>{l.label} · {date(l.createdAt)}</small><p style={{whiteSpace:'pre-wrap'}}>{l.body}</p></article>)}
 {(error||err)&&<p role="alert">{error||err}</p>}
 {data&&ticket.status!=='CLOSED'&&<form onSubmit={e=>{e.preventDefault();void respond(String(new FormData(e.currentTarget).get('body')))}}><label>پاسخ<textarea name="body" maxLength={1800} required/></label>
 <button disabled={busy} className="btn">ارسال پاسخ</button>
 <button className="btn sec" type="button" disabled={busy} onClick={()=>void respond('',true)}>بستن تیکت</button></form>}
 <button className="btn sec" onClick={done}>بازگشت به فهرست</button></section>
}
export function StatementSupport({ id }: { id: string }) {
  const { buildingId, setBuildingId, loading } = useSession();
  const { data: statement, error, refresh } = useLoad<Statement>('/statements/' + encodeURIComponent(id));
  if (error) return <main className="screen"><p role="alert">{error}</p>
    <button className="btn" onClick={refresh}>تلاش دوباره</button><Link href="/statements">صورت‌حساب‌ها</Link></main>;
  if (loading || !statement) return <main className="screen">در حال دریافت صورت‌حساب…</main>;
  if (buildingId !== statement.building.id) return <main className="screen">
    <p>این پرسش مربوط به {statement.building.name} است.</p>
    <button className="btn" onClick={() => setBuildingId(statement.building.id)}>تغییر ساختمان به {statement.building.name}</button>
    <Link href="/statements">انصراف</Link>
  </main>;
  return <Hub page="support" statement={statement} />;
}

export function Hub({page,statement}:{statement?:Statement;page:'support'|'notify'|'identity'}){
 const {buildingId,unit,atDesk,crewOnly,isStaff}=useSession();
 const root='/buildings/'+buildingId+'/services';
 const back=crewOnly?atDesk?'/lobby':'/console/requests':isStaff?'/console':'/home';
 return <><TopBar back={back} title={{support:'تیکت‌ها',notify:'اعلان حسابداری',identity:'مشخصات واحد'}[page]}/>
 <main className="screen hub" key={root+unit?.id}>{buildingId&&(page==='support'?<Support root={root} statement={statement}/>:page==='notify'?<Notify root={root}/>:unit?<Identity root={root} id={unit.id} number={unit.number}/>:<Link href="/profile">انتخاب واحد</Link>)}</main></>
}
function Support({root,statement}:{root:string;statement?:Statement}){
 const {data,error,refresh}=useLoad<{available:string[];tickets:Ticket[]}>(root+'/tickets');
 const [selected,pick]=useState<Ticket>(),[form,create]=useState(!!statement),[message,say]=useState(''),[busy,set]=useState(false);
 if(selected)return <Thread root={root} ticket={selected} done={()=>{pick(undefined);refresh()}}/>;
 if(!data)return <p>{error||'در حال دریافت…'}</p>;
 return <>{message&&<p role="status">{message}</p>}
 {form?<form className="card" onSubmit={async e=>{e.preventDefault();set(true);try{await api(root+'/tickets',{json:Object.fromEntries(new FormData(e.currentTarget))});say('تیکت ثبت شد');create(false);refresh()}catch(err){say(msg(err))}finally{set(false)}}}>
 <label>چه کسی پیام را ببیند؟<select required name="destination" defaultValue=""><option disabled value="">انتخاب مقصد</option>{data.available.map(r=><option key={r} value={r}>{destinations[r]}</option>)}</select></label>
 <small>همهٔ اعضای تیم انتخاب‌شده پیام را می‌بینند. رمز یا اطلاعات کارت ننویسید.</small>
 {statement && <strong>{statement.building.name} · واحد {faDigits(statement.unit.number)}</strong>}
 <label>موضوع<input required name="subject" maxLength={90} defaultValue={statement ? `صورت‌حساب ${statement.period.label} · واحد ${faDigits(statement.unit.number)}` : ''}/></label>
 <label>شرح درخواست<textarea required name="body" maxLength={1800} defaultValue={statement ? `شناسهٔ صورت‌حساب ${statement.id}\n` : ''}/></label>
 <button className="btn" disabled={busy}>ارسال تیکت</button><button type="button" className="btn sec" onClick={()=>create(false)}>انصراف</button></form>:
 <><button className="btn" onClick={()=>{say('');create(true)}}>تیکت جدید</button>
 {data.tickets.length===0&&<p>هنوز تیکتی ندارید.</p>}
 {data.tickets.map(t=><button className="card" key={t.id} onClick={()=>pick(t)}><small>{t.mine?'ارسالی':'دریافتی'} · {destinations[t.destination]}</small><b>{t.subject}</b><span>{labels[t.status]} ‹</span></button>)}</>}</>
}
function Notify({root}:{root:string}){
 const {data,error}=useLoad<{templates:Record<string,string>;units:{id:string;number:string;people:{id:string;displayName:string|null}[]}[]}>(root+'/audience');
 const [template,choose]=useState('due'),[people,select]=useState<string[]>([]),[query,filter]=useState(''),[review,show]=useState(false),[message,say]=useState(''),[busy,set]=useState(false);
 if(!data)return <p>{error||'در حال دریافت…'}</p>;
 return <section className="card">{message&&<p role="status">{message}</p>}
 {!review&&<label>پیام آماده<select value={template} onChange={e=>choose(e.target.value)}><option value="due">یادآوری شارژ</option><option value="receipt">پیگیری رسید</option><option value="check">بررسی صورت‌حساب</option></select></label>}
 <p>{data.templates[template]}</p><b>گیرندگان در برنامه · {faDigits(people.length)} نفر</b>
 {!review&&<label>جستجوی شماره واحد<input value={query} onChange={e=>filter(e.target.value)}/></label>}
 <div style={{maxHeight:'42vh',overflow:'auto'}}>{data.units.filter(u=>review||faDigits(u.number).includes(faDigits(query))).map(u=>u.people.filter(p=>!review||people.includes(p.id)).map(p=><label key={u.id+p.id} className="metric">واحد {faDigits(u.number)} · {p.displayName||'عضو'}{!review&&<input type="checkbox" checked={people.includes(p.id)} onChange={e=>select(e.target.checked?[...people,p.id]:people.filter(v=>v!==p.id))}/>}</label>))}</div>
 {review?<><button className="btn" disabled={busy} onClick={async()=>{set(true);try{const r=await api<{count:number}>(root+'/notify',{json:{template,people}});say('در صندوق '+faDigits(r.count)+' نفر ثبت شد');select([]);show(false)}catch(e){say(msg(e))}finally{set(false)}}}>تأیید و ارسال</button><button className="btn sec" disabled={busy} onClick={()=>show(false)}>ویرایش گیرندگان</button></>:<button className="btn" disabled={!people.length} onClick={()=>{say('');show(true)}}>بازبینی قبل از ارسال</button>}</section>
}
type Party={unitId:string;name:string;party:string;sector:string;representative:string;nationalId:string};
function Identity({root,id,number}:{root:string;id:string;number:string}){
 const {data,error}=useLoad<{sector:string|null;items:Party[]}>(root+'/party');
 const old=data?.items.find(x=>x.unitId===id);
 const [sector,route]=useState(''),[party,type]=useState(''),[message,say]=useState('');
 if(!data)return <p>{error||'در حال دریافت…'}</p>;
 const business=(data.sector||sector||old?.sector)==='BUSINESS',legal=(party||old?.party)==='COMPANY';
 return <form className="card" onSubmit={async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));try{await api(root+'/party',{json:{...body,unitId:id,representative:legal?body.representative:body.name}});say('ثبت شد. این اطلاعات به‌تنهایی حق نمایندگی ایجاد نمی‌کند.')}catch(x){say(msg(x))}}}>
 <b>واحد {faDigits(number)}</b>
 {data.sector?<><input type="hidden" name="sector" value={data.sector}/><p>{business?"ساختمان تجاری و اداری":"ساختمان مسکونی"}</p></>:<label>نوع ساختمان<select required value={data.sector||sector||old?.sector||''} name="sector" onChange={e=>route(e.target.value)}><option value="">انتخاب کنید</option><option value="RESIDENTIAL">مسکونی</option><option value="BUSINESS">تجاری و اداری</option></select></label>}
 {(data.sector||sector||old?.sector)&&<label>{business?'بهره‌بردار دفتر یا فروشگاه':'مالک یا مستأجر واحد مسکونی'}<select name="party" required value={party||old?.party||''} onChange={e=>type(e.target.value)}><option value="">انتخاب کنید</option><option value="PERSON">شخص حقیقی</option><option value="COMPANY">شخص حقوقی</option></select></label>}
 {(party||old?.party)&&<><label>{legal?'نام ثبتی شرکت':'نام و نام خانوادگی'}<input key={String(legal)} name="name" defaultValue={old?.party===(party||old?.party)?old?.name:''} required maxLength={120}/></label>
 {legal&&<><label>شناسهٔ ملی شرکت<input name="nationalId" inputMode="numeric" minLength={11} maxLength={11} defaultValue={old?.nationalId} required/></label><label>نمایندهٔ مجاز<input name="representative" defaultValue={old?.representative} required/></label></>}
 <button className="btn">ثبت مشخصات</button></>}
 {message&&<p role="status">{message}</p>}</form>
}
