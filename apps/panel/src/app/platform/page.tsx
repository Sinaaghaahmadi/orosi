'use client';
import {useState,useEffect} from 'react';
import {api,ApiError} from '@/lib/api';
import {Mark} from '@/components/Emblem';
import './desk.css';

type Person={id:string;phone:string;contact:string;displayName:string|null;createdAt:string;lastSeenAt:string|null;memberships:{buildingId:string;role:string;unit:{number:string}|null}[]};
type Building={id:string;name:string;createdAt:string;units:{number:string;floor:number;block:string|null;areaM2:string}[]};
type Data={people:Person[];buildings:Building[];balances:{id:string;fund:string;amount:string}[];activity:{buildingId:string;action:string;_count:number}[];events:{userId:string;region:string|null;createdAt:string}[];devices:number;ms:number;analytics:boolean;push:boolean};
const roles:Record<string,string>={OWNER:'مالک',TENANT:'مستأجر',PROXY:'وکیل',BOARD:'هیئت‌مدیره',MANAGER:'مدیر',ACCOUNTANT:'حسابدار',STAFF:'خدمات',ADMIN:'ادمین',LOBBY:'لابی',TECHNICIAN:'تکنسین'};
const names='مرکزی|گیلان|مازندران|آذربایجان شرقی|آذربایجان غربی|کرمانشاه|خوزستان|فارس|کرمان|خراسان رضوی|اصفهان|سیستان و بلوچستان|کردستان|همدان|چهارمحال و بختیاری|لرستان|ایلام|کهگیلویه و بویراحمد|بوشهر|زنجان|سمنان|یزد|هرمزگان|تهران|اردبیل|قم|قزوین|گلستان|خراسان شمالی|خراسان جنوبی|البرز'.split('|');
const points=[[127,133],[113,65],[196,85],[52,46],[27,53],[64,135],[103,197],[186,249],[258,239],[340,104],[166,171],[344,270],[65,108],[99,127],[133,190],[97,155],[63,158],[139,216],[156,258],[87,85],[238,113],[223,191],[256,296],[170,108],[84,42],[151,130],[126,97],[245,72],[302,67],[320,174],[151,100]];
const fmt=(n:number|bigint)=>n.toLocaleString('fa-IR');
const date=(s:string|null)=>s?new Date(s).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'ثبت نشده';
const tabs=['نمای کلی','ساختمان‌ها','حساب‌ها','نقشه و زمان ورود','ارتباطات','سلامت فنی'];
const call=<T,>(path:string,json?:unknown)=>api<T>('/platform/'+path,{json,headers:{'x-orosi-platform':'1'}});
function Skyline({b}:{b:Building}){
  const blocks=new Set(b.units.map(u=>u.block).filter(Boolean)).size;
  const tower=b.units.some(u=>u.floor>=8);
  const heights=blocks>1?[64,91,73]:tower?[106]:[47];
  return <svg viewBox="0 0 180 120" width="145" role="img" aria-label={blocks>1?'چند بلوک':tower?'برج':'کم‌ارتفاع'}>
    <circle cx="120" cy="48" r="38" fill="#ddb45d" opacity=".15"/>
    {heights.map((h,i)=><g key={i} transform={'translate('+(90-24*heights.length+i*48)+' '+(112-h)+')'}>
      <path d={'M0 '+h+'V10 Q19 -8 38 10 V'+h+'Z'} fill="#15345a" stroke="#e3b767"/>
      <path d={'M38 10l8 6V'+h+'h-8Z'} fill="#20646a"/>
      {Array.from({length:Math.floor((h-12)/11)*3},(_,j)=><rect key={j} x={6+j%3*10} y={12+Math.floor(j/3)*11} width="6" height="8" rx="2" fill={j%4?'#58babe':'#f6ce79'}/>)}
    </g>)}<path d="M6 112H174" stroke="#ddb45d"/></svg>
}
export default function Desk(){
  const [segment,group]=useState(''),[page,turn]=useState(0);
  const [now]=useState(()=>Date.now());
  const [d,set]=useState<Data|null>(null),[note,say]=useState(''),[tab,go]=useState(0),[id,pick]=useState(''),[q,search]=useState(''),[role,filter]=useState(''),[region,locate]=useState(''),[hour,when]=useState(-1),[busy,wait]=useState(false);
  async function run(job:()=>Promise<void>){
    wait(true);say('');
    try{await job()}catch(e){if(e instanceof ApiError && e.status===401)set(null);say(e instanceof Error?e.message:'خطا در ارتباط')}finally{wait(false)}
  }
  async function refresh(){set(await call<Data>('overview'))}
  useEffect(()=>{let live=true;call<Data>('overview').then(x=>{if(live)set(x)}).catch(e=>{if(live && e.status!==401)say('ارتباط با سرور برقرار نشد')});return()=>{live=false}},[]);
  useEffect(()=>{
    if(!d)return;
    const timeout=window.setTimeout(()=>{set(null);say('برای حفظ امنیت دوباره وارد شوید')}, 60*60*1000);
    return ()=>window.clearTimeout(timeout);
  },[d]);
  if(!d)return <main className="desk gate"><form className="card royal" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(async()=>{await call('login',{username:f.get('username'),password:f.get('password')});await refresh()})}}>
    <Mark className="seal"/><h1>مدیریت کل اُرُسی</h1><p>ورود اختصاصی مدیر سامانه</p>
    <label>نام کاربری<input required autoComplete="username" dir="ltr" name="username"/></label>
    <label>گذرواژه<input required type="password" name="password" dir="ltr" autoComplete="current-password"/></label>
    <button className="btn" disabled={busy}>ورود به داشبورد</button><output>{note}</output><a href="/app">بازگشت به ورودی ساختمان</a></form></main>;
  const {people,buildings,events}=d;
  const building=buildings.find(b=>b.id===id);
  const current=(s:string|null)=>!!s&&Date.parse(s)>now-30*86400000;
  const members=(key:string)=>people.filter(u=>!key||u.memberships.some(m=>m.buildingId===key));
  const scoped=members(id);
  const active=(u:Person)=>current(u.lastSeenAt);
  const total=(key:string)=>d.balances.filter(x=>!key||key===x.id).reduce((sum,x)=>sum+BigInt(x.amount),BigInt(0));
  const nav=(i:number,key='')=>{pick(key);go(i);group('');turn(0);search('');filter('');when(-1);locate('');say('')};
  function edit(x:Building|Person){
    const user='displayName' in x;
    const previous=user?x.displayName:x.name;
    const name=window.prompt(user?'نام نمایشی حساب در همه ساختمان‌ها':'نام ساختمان',previous||'')?.trim();
    if(name && name!==previous)void run(async()=>{await call('edit',{type:user?'user':'building',id:x.id,name,previous});await refresh();say('تغییر در سابقه ثبت شد')})
  }
  const peopleById=new Map(people.map(u=>[u.id,u]));
  const localHour=(s:string)=>{const t=new Date(Date.parse(s)+12600000);return ((t.getUTCDay()+1)%7)*24+t.getUTCHours()};
  const hits=events.filter(e=>!id||peopleById.get(e.userId)?.memberships.some(m=>m.buildingId===id));
  const counts=Array<number>(168).fill(0);
  const areas=new Map<string,number>();
  for(const hit of hits){counts[localHour(hit.createdAt)]++;const key=hit.region||'?';areas.set(key,(areas.get(key)||0)+1)}
  const peak=Math.max(...counts,1);
  const menu=(i:number)=> <button key={i} aria-pressed={tab===i} onClick={()=>nav(i)}>{tabs[i]}</button>;
  const matches=scoped.filter(u=>(segment==='new'?current(u.createdAt):segment==='active'?active(u):segment==='idle'?!active(u):true)&&(!role||u.memberships.some(m=>m.role===role&&(!id||m.buildingId===id)))&&[u.phone,u.contact,u.displayName,u.phone.replace('+98','0')].join(' ').includes(q));
  return <main className="desk">
    <aside><Mark className="seal"/><h2>اُرُسی • مدیریت کل</h2>{tabs.map((_,i)=>menu(i))}
    <button onClick={()=>run(refresh)}>تازه‌سازی</button><button onClick={()=>run(async()=>{await call('logout',{});set(null);nav(0)})}>خروج امن</button></aside>
    <section><small>مرکز مدیریت  /  {tabs[tab]}  {building&&' / '+building.name}</small>
    <h1>{building?.name||tabs[tab]}</h1><output role="status">{busy?'در حال پردازش…':note}</output>
    {building&&<div className="tools"><button onClick={()=>nav(1)}>همه ساختمان‌ها</button>{[1,2,3,4].map(i=><button key={i} onClick={()=>nav(i,id)}>{i===1?'جزئیات':tabs[i]}</button>)}<button onClick={()=>edit(building)}>ویرایش نام</button></div>}
    {(tab===0||building&&tab===1)&&<div className="tiles">{[
      ['جذب • حساب جدید در ۳۰ روز',fmt(scoped.filter(u=>current(u.createdAt)).length),2],
      ['محصول • فعال در ۳۰ روز',fmt(scoped.filter(active).length)+' از '+fmt(scoped.length),2],
      ['مانده بانک • ریال',fmt(total(id)),1],
      ['فنی • زمان خواندن داده',fmt(d.ms)+' ms',5],
      ['ورود موفق • ۳۰ روز',d.analytics?fmt(hits.length):'ثبت خاموش',3],
      ['ساختمان‌ها',fmt(buildings.length),1]
    ].map(([label,value,to])=><button className="card" key={label} onClick={()=>{nav(Number(to),label==='ساختمان‌ها'?'':id);if(to===2)group(String(label).startsWith('جذب')?'new':'active')}}>{label}<strong>{value}</strong></button>)}</div>}
    {(tab===0||tab===1)&&!building&&<><h2>ساختمان‌ها</h2><input placeholder="جست‌وجوی ساختمان" value={q} onChange={e=>search(e.target.value)}/>
    <div className="tiles">{buildings.filter(b=>b.name.includes(q)).map(b=>{
      const list=members(b.id),n=list.filter(active).length;
      return <button className="card royal" key={b.id} onClick={()=>nav(1,b.id)}><Skyline b={b}/><strong>{b.name}</strong>
      {fmt(b.units.length)} واحد • {fmt(list.length)} حساب<p>{fmt(total(b.id))} ریال</p>
      <progress value={n} max={list.length||1}/><small>{fmt(n)} حساب فعال در ۳۰ روز</small></button>})}</div></>}
    {tab===1&&building&&<>
      <div className="tiles"><article className="card"><Skyline b={building}/><h2>{fmt(building.units.length)} واحد</h2>ایجاد {date(building.createdAt)}</article>
      <article className="card"><h2>مانده صندوق‌ها • ریال</h2>{d.balances.filter(x=>x.id===id).map(x=><p key={x.fund}>{x.fund} • {fmt(BigInt(x.amount))}</p>)}</article>
      <article className="card"><h2>رویدادهای ساختمان • ۳۰ روز</h2>{d.activity.filter(x=>x.buildingId===id).sort((a,b)=>b._count-a._count).map(x=><p key={x.action}>{x.action} • {fmt(x._count)}</p>)}</article></div>
      <h2>دفتر واحدها</h2><div className="tiles">{building.units.map(u=><details className="card" key={u.number}><summary>{u.block} • واحد {u.number} • طبقه {fmt(u.floor)}</summary>{u.areaM2} متر مربع
      {scoped.filter(x=>x.memberships.some(m=>m.buildingId===id&&m.unit?.number===u.number)).map(x=><p key={x.id}><a href={'tel:'+x.contact}>{x.displayName} <bdi>{x.contact}</bdi></a></p>)}</details>)}</div></>}
    {(tab===2||tab===4)&&<>
      {tab===4&&<p>صندوق داخلی • پوش {d.push?'آماده':'نیازمند کلید'} • پیامک کاوه‌نگار غیرفعال</p>}
      <div className="tools"><input placeholder="نام یا تلفن" value={q} onChange={e=>{turn(0);search(e.target.value.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))))}}/>
      <select value={segment} onChange={e=>{turn(0);group(e.target.value)}}><option value="">همه حساب‌ها</option><option value="active">فعال</option><option value="idle">بدون فعالیت اخیر</option><option value="new">جذب ۳۰ روز</option></select>
      <select value={role} onChange={e=>{turn(0);filter(e.target.value)}}><option value="">همه نقش‌ها</option>{Object.entries(roles).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>
      <select value={id} onChange={e=>{turn(0);pick(e.target.value)}}><option value="">همه ساختمان‌ها</option>{buildings.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      <p>{fmt(matches.length)} حساب • تازه‌ترین ثبت‌نام در ابتدا</p>
      <div className="tools"><button disabled={!page} onClick={()=>turn(page-1)}>قبلی</button>صفحه {fmt(page+1)}<button disabled={(page+1)*40>=matches.length} onClick={()=>turn(page+1)}>بعدی</button></div>
      {matches.slice(page*40,(page+1)*40).map(u=><details className="card person" key={u.id}><summary>{u.displayName||'بدون نام'} • <bdi>{u.contact}</bdi> • {active(u)?'فعال':'بدون فعالیت اخیر'}</summary>
      <p>عضویت {date(u.createdAt)} • آخرین مشاهده {date(u.lastSeenAt)}</p>
      <div className="tools"><a href={'tel:'+u.contact}>تماس</a><button onClick={()=>{
        const phone=window.prompt('شماره تماس دفترچه • شماره ورود تغییر نمی‌کند',u.contact)?.trim();
        if(phone && phone!==u.contact)void run(async()=>{await call('contact',{id:u.id,previous:u.contact,phone});await refresh();say('شماره تماس ثبت شد')})
      }}>ویرایش شماره تماس</button><button onClick={()=>edit(u)}>ویرایش نام حساب</button></div>
      {u.memberships.filter(m=>!id||m.buildingId===id).map((m,i)=><div className="tools" key={i}>
        <button onClick={()=>nav(1,m.buildingId)}>{buildings.find(b=>b.id===m.buildingId)?.name} • {roles[m.role]} {m.unit?.number}</button>
        {tab===4&&<button disabled={busy} onClick={()=>{
          const title=window.prompt('متن اعلان صندوق و پوش برای '+u.displayName+' (تا ۱۲۰ نویسه)')?.trim();
          if(title&&window.confirm('ارسال به حساب '+u.displayName+'؟ '+title))void run(async()=>{
            const r=await call<{accepted:number}>('notify',{userId:u.id,buildingId:m.buildingId,title});
            say('در صندوق ثبت شد • پذیرش سرویس پوش برای '+fmt(r.accepted)+' دستگاه')
          })
        }}>ارسال اعلان</button>}</div>)}
      </details>)}</>}
    {tab===3&&<>
      <p>ورودهای موفق ۳۰ روز اخیر • استان تقریبی شبکه، مستقل از محل ساختمان • ساعت تهران</p>
      {!d.analytics&&<p>ثبت ورود خاموش است.</p>}
      <div className="tiles"><article className="card"><h2>ایران • پراکندگی ورود</h2>
      <svg viewBox="0 0 420 360" aria-label="نقشه شماتیک ایران">
      <path d="M12 13L42 31 76 12 100 48 103 68 152 88 210 83 231 66 252 60 275 36 311 47 345 69 388 78 383 126 370 155 380 186 365 213 390 249 401 292 372 301 361 339 289 323 274 298 251 294 216 310 177 289 138 240 117 221 86 223 81 189 43 151 56 117 29 91Z" fill="#133650" stroke="#c7a25c" strokeWidth="2"/>
      {points.map(([x,y],i)=>{const key=String(i).padStart(2,'0'),n=areas.get(key)||0;return <circle key={key} cx={x} cy={y} r={Math.min(14,3+Math.sqrt(n))} fill={region===key?'white':n?'#efb748':'#388683'} onClick={()=>locate(key)}><title>{names[i]} • {fmt(n)}</title></circle>})}</svg>
      <select value={region} onChange={e=>locate(e.target.value)}><option value="">همه استان‌ها</option>{names.map((name,i)=>{const key=String(i).padStart(2,'0');return <option value={key} key={key}>{name} • {fmt(areas.get(key)||0)}</option>})}<option value="?">نامشخص • {fmt(areas.get('?')||0)}</option></select></article>
      <article className="card"><h2>تراکم ورود • شنبه تا جمعه</h2><small>از راست ساعت ۰ تا ۲۳ • طلایی پررنگ‌تر یعنی ورود بیشتر</small>
      <div className="heat">{counts.map((n,i)=><button key={i} title={fmt(i%24)+' • '+fmt(n)+' ورود'} aria-label={fmt(i%24)+' • '+fmt(n)} style={{background:'rgba(241,185,73,'+(.08+.92*n/peak)+')'}} aria-pressed={hour===i} onClick={()=>when(i)}/>)}</div>
      <button onClick={()=>when(-1)}>{hour<0?'تمام ساعات':['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'][Math.floor(hour/24)]+' ساعت '+fmt(hour%24)+' ×'}</button></article></div>
      {hits.filter(e=>(hour<0||hour===localHour(e.createdAt))&&(!region||region===(e.region||'?'))).map((e,i)=>{const u=peopleById.get(e.userId);return <button className="person" key={i} onClick={()=>{nav(2,id);search(u?.phone||'')}}>{u?.displayName||'حساب'} • {e.region?names[Number(e.region)]||'نامشخص':'نامشخص'} • {date(e.createdAt)}</button>})}</>}
    {tab===0&&<article className="card"><h2>جذب و بازگشت • ۳۰ روز</h2>
      {['حساب‌های جدید','حداقل یک ورود ثبت‌شده','ورود دوباره'].map((title,i)=>{
        const n=people.filter(u=>current(u.createdAt)&&(!i||events.filter(x=>x.userId===u.id).length>=i)).length;
        return <button className="person" key={title} onClick={()=>{nav(2);group('new')}}>{title} • {i&&!d.analytics?'ثبت خاموش':fmt(n)}<progress value={n} max={people.filter(u=>current(u.createdAt)).length||1}/></button>
      })}</article>}
    {tab===5&&<div className="tiles"><article className="card">خواندن داده از سرور<strong>{fmt(d.ms)} میلی‌ثانیه</strong></article><article className="card">دستگاه‌های ثبت‌شده<strong>{fmt(d.devices)}</strong>پوش {d.push?'پیکربندی شده':'پیکربندی نشده'}</article><article className="card">ثبت استان ورود<strong>{d.analytics?'فعال':'خاموش'}</strong>کاوه‌نگار خاموش</article></div>}
    </section></main>
}
