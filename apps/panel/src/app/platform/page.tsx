'use client';
import {Activity} from '@/components/ProfileTools';
import {Thread,useLoad,date as serviceDate,msg,type Ticket} from '@/components/ServiceHub';
import {UnitHistory} from '@/components/UnitHistory';
import {FinanceReview} from '@/components/FinanceReview';
import {useState,useEffect} from 'react';
import {api,ApiError} from '@/lib/api';
import {Mark,GlassWindow,GLASS} from '@/components/Emblem';
import './desk.css';
import {BuildingPortrait} from './BuildingPortrait';
import {Atlas} from './Atlas';

type Person={id:string;phone:string;contact:string;displayName:string|null;createdAt:string;lastSeenAt:string|null;memberships:{id:string;guardDuty:boolean;buildingId:string;role:string;unit:{id:string;number:string}|null}[]};
type Building={facilities:{name:string}[];city:string|null;latitude:number|null;longitude:number|null;id:string;slug:string;name:string;createdAt:string;units:{id:string;number:string;floor:number;block:string|null;areaM2:string}[]};
type Data={financeEnabled:boolean;billState:Record<string,string>;sampleMap:boolean;asOf:number;requests:{id:string;number:number;unitId:string|null;title:string;body:string|null;requesterId:string;assigneeId:string|null;buildingId:string;createdAt:string;status:string;dueAt:string}[];pending:{id:string;unitId:string;makerId:string;bankReference:string;memo:string|null;source:string;paidOn:string|null;receiptMime:string|null;buildingId:string;createdAt:string;amountRial:string}[];invites:{id:string;unitId:string|null;displayName:string|null;phone:string;role:string;invitedById:string|null;expiresAt:string;buildingId:string;createdAt:string;usedAt:string|null}[];username:string;plans:Plan[];flows:{debitRial:string;creditRial:string;entry:{seq:number;memo:string;createdAt:string;buildingId:string}}[];people:Person[];buildings:Building[];balances:{id:string;fund:string;amount:string}[];activity:{buildingId:string;action:string;_count:number}[];events:{userId:string;region:string|null;createdAt:string}[];devices:number;ms:number;analytics:boolean;push:boolean};
const roles:Record<string,string>={OWNER:'مالک',TENANT:'مستأجر',PROXY:'وکیل',BOARD:'هیئت‌مدیره',MANAGER:'مدیر',ACCOUNTANT:'حسابدار',STAFF:'خدمات',ADMIN:'ادمین',LOBBY:'لابی',TECHNICIAN:'تکنسین'};
const names='مرکزی|گیلان|مازندران|آذربایجان شرقی|آذربایجان غربی|کرمانشاه|خوزستان|فارس|کرمان|خراسان رضوی|اصفهان|سیستان و بلوچستان|کردستان|همدان|چهارمحال و بختیاری|لرستان|ایلام|کهگیلویه و بویراحمد|بوشهر|زنجان|سمنان|یزد|هرمزگان|تهران|اردبیل|قم|قزوین|گلستان|خراسان شمالی|خراسان جنوبی|البرز'.split('|');
const fmt=(n:number|bigint)=>n.toLocaleString('fa-IR');
const date=(s:string|null)=>s?new Date(s).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'ثبت نشده';
const tabs=['نمای کلی','ساختمان‌ها','حساب‌ها','نقشه ساختمان‌ها','ارتباطات','سلامت فنی'];
const call=<T,>(path:string,json?:unknown)=>api<T>('/platform/'+path,{json,headers:{'x-orosi-platform':'1'}});
type Plan={buildingId:string;tier:string;state:string;until:string|null;revision:number};

type Detail={checks:{id:string;title:string;amountRial:string;makerId:string;roles:string[];required:number;approvals:{approverId:string;decision:string}[]}[];plan:Plan|null;events:{startAt?:string;endAt?:string;caseId?:string;assigned?:string|null;due?:string;kind:string;at:string;title:string;status:string;unit:string|null;actor:string|null;amount:string|null}[];periods:{year:number;month:number;status:string}[];statements:{id:string;unitId:string;dueDate:string;status:string;period:{month:number;year:number;publishedAt:string|null};amountRial:string}[];debts:{unit:string;amount:string}[]};
const fa:Record<string,string>={...roles,'platform.journeys.read':'مشاهده مسیر فعالیت‌ها',EXPECTED:'منتظر مراجعه',ASKING:'منتظر پاسخ واحد',ADMIT:'اجازه ورود',WAIT:'منتظر بماند',DECLINE:'اجازه ورود ندهید',ADMITTED:'وارد شد',TURNED_AWAY:'پذیرفته نشد',LEFT:'خارج شد',created:'ثبت',status:'تغییر وضعیت',assign:'ارجاع',priority:'اولویت',note:'یادداشت',follow:'پیگیری',rate:'امتیاز',reopen:'بازگشایی',cost:'هزینه',handover:'تحویل شیفت',incident:'حادثه',FREE:'رایگان',PANJEREH:'پنجره',TALAR:'تالار',EMARAT:'عمارت',trial:'آزمایشی',active:'فعال',paused:'تعلیق',expired:'منقضی',OPEN:'باز',CLOSING:'در حال بستن',CLOSED:'بسته',PAID:'پرداخت شده',OVERDUE:'معوق',PARTIAL:'ناقص',DUE:'پرداخت نشده',POSTED:'ثبت قطعی',PENDING:'منتظر بررسی',REJECTED:'رد شده',APPROVED:'تأیید شده',CANCELED:'لغو شده',DONE:'انجام شده',ASSIGNED:'ارجاع شده',RECEIVED:'دریافت شده',REVIEWING:'در بررسی',WAITING:'منتظر',PICKED_UP:'تحویل شده',CONFIRMED:'قطعی',WAITLIST:'صف انتظار',REQUESTED:'درخواست شده',HELD:'در امانت',OPERATING:'جاری',RESERVE:'اندوخته','platform.unit':'ویرایش واحد','platform.plan':'ویرایش عضویت','platform.rename':'ویرایش نام'};
const label=(s:string)=>fa[s]||s;
const planOf=(b:Building,p?:Plan|null)=>p?p.tier:({'demo-free-golha':'FREE','demo-panjereh-sarv':'PANJEREH','demo-talar-aseman':'TALAR','demo-emarat-almas':'EMARAT'} as Record<string,string>)[b.slug]||'';
const stateOf=(p:Plan|null|undefined,now:number)=>!p?'unknown':p.until&&Date.parse(p.until+'T23:59:59.999+03:30')<now?'expired':p.state;
fa.GUARD='حراست';fa['platform.location']='ثبت موقعیت';fa['platform.duty']='تغییر مسئولیت';
fa.ATTENDED='حضور ثبت شد';fa.NO_SHOW='عدم حضور';
fa.unknown='نامشخص';
const money=(n:bigint|string)=>typeof n==='bigint'||/^-?\d+$/.test(n)?fmt(BigInt(n))+' ریال':'مبلغ ثبت نشده';
const digits=(s:string)=>s.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace('٫','.');
function Info({text}:{text:string}){
 const [open,show]=useState(false);
 return <span className="about"><button type="button" aria-expanded={open} aria-label={'راهنما • '+text} onClick={()=>show(!open)}>i</button>{open&&<span role="note">{text}</span>}</span>
}
function Heading({title,help}:{title:string;help:string}){return <h2>{title} <Info text={help}/></h2>}
type DeskRow={key:string;title:string;subject:string;category:string;detail:string;body:React.ReactNode};
function SectionIcon({kind=0}:{kind?:number}){
 const paths=['M4 20V10h4v10M10 20V4h4v16M16 20V7h4v13','M3 12h4l3-8 4 16 3-8h4','M4 18L18 4M10 4h8v8M4 21h16','M4 5h16v14H4zM8 10l3 2-3 2M13 15h3','M4 5h16v14H4zM4 6l8 7 8-7','M12 3L2 21h20zM12 9v5M12 17v1','M5 21V3h14v18M9 7h1m4 0h1M9 11h1m4 0h1M11 21v-5h2v5'];
 return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]}/></svg>
}
function Fold({title,kind,children}:{title:string;kind:number;children:React.ReactNode}){
 return <details className="deskFold"><summary><SectionIcon kind={kind}/>{title}</summary>{children}</details>
}
function Records({rows,extra,technical,heading,labels,close}:{rows:DeskRow[];extra:string;technical:boolean;heading:string;labels:string[];close?:()=>void}){
 const [query,find]=useState(''),[limit,more]=useState(25),[category,filter]=useState(''),[selected,select]=useState('');
 const normalize=(v:string)=>v.toLowerCase().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[٬, ‌]/g,'');
 const options=Array.from(new Set(rows.map(x=>x.category)));
 const list=rows.filter(x=>(!category||x.category===category)&&normalize([x.title,x.subject,x.detail,x.category].join(' ')).includes(normalize(query)));
 const reset=()=>{more(25);select('')};
 return <section className="drill card" tabIndex={-1} aria-label={heading}>
 <div className="reportTop"><h2>{heading}</h2>{close&&<button onClick={close}>بستن جزئیات ×</button>}</div>
 {extra&&<p>{extra}</p>}{!technical&&<>
 <div className="tools"><input type="search" aria-label="جست‌وجو در فهرست" placeholder="جست‌وجو در فهرست" value={query} onChange={e=>{find(e.target.value);reset()}}/>
 <select aria-label={'فیلتر بر اساس '+labels[1]} value={category} onChange={e=>{filter(e.target.value);reset()}}><option value="">همه موارد</option>{options.map(v=><option key={v} value={v}>{v}</option>)}</select>
 {(category||query)&&<button onClick={()=>{filter('');find('');reset()}}>پاک کردن فیلتر</button>}
 <small role="status">{fmt(list.length)} از {fmt(rows.length)} مورد</small></div>
 {!list.length?<p>{rows.length?'نتیجه‌ای با این فیلتر پیدا نشد.':'موردی ثبت نشده است.'}</p>:
 <div className="gridScroll"><table aria-label={heading}><thead><tr>{[...labels,'جزئیات'].map(v=><th key={v} scope="col">{v}</th>)}</tr></thead>
 {list.slice(0,limit).map(x=><tbody key={x.key}><tr><th scope="row">{x.subject}</th><td data-label={labels[1]}>{x.category}</td><td data-label={labels[2]}>{x.detail}</td>
 <td><button aria-expanded={selected===x.key} aria-label={'جزئیات '+x.subject} onClick={()=>select(selected===x.key?'':x.key)}>{selected===x.key?'بستن':'مشاهده'}</button></td></tr>
 {selected===x.key&&<tr><td colSpan={4}>{x.body}</td></tr>}</tbody>)}</table></div>}
 {list.length>limit&&<button onClick={()=>more(limit+25)}>نمایش بیشتر</button>}</>}</section>
}
function Plot({values,title,days,details,metric}:{metric:number;details:(index:number)=>React.ReactNode;values:bigint[];title:string;days:string[]}){
 const [pos,choose]=useState(-1);
 const max=values.reduce((a,b)=>a>b?a:b,BigInt(0)),min=values.reduce((a,b)=>a<b?a:b,BigInt(0));
 const span=max-min||BigInt(1);
 const last=pos<0?values.length-1:pos;
 const y=(n:bigint)=>max===min?96:Number((max-n)*BigInt(92)/span)+4;
 const line=[2,3,5].includes(metric);
 const x=(i:number)=>(i+.5)*100/values.length;
 const path=values.map((n,i)=>[x(i),y(n)].join(',')).join(' ');
 if(!values.length)return <p>هنوز داده‌ای ثبت نشده است.</p>;
 return <div className="plot"><b>{title}</b><p aria-live="polite">{days[last]} • {fmt(values[last])}</p>
  {max===min&&<p>در این بازه همهٔ مقادیر صفر است.</p>}
 <div className={line?'series timeline':'series'} dir="ltr">
 {line&&<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
 <line x1="0" x2="100" y1={y(BigInt(0))} y2={y(BigInt(0))} stroke="#ffffff66" vectorEffect="non-scaling-stroke"/>
 <polyline points={path} fill="none" stroke="#61ddca" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
 </svg>}{values.map((n,i)=><button type="button" key={i} title={days[i]+' • '+fmt(n)} aria-label={days[i]+' • '+fmt(n)} aria-pressed={i===last} onClick={()=>choose(i)}><span style={line?{top:y(n)+"%"}:{top:Math.min(y(n),y(BigInt(0)))+'%',height:Math.max(1,Math.abs(y(n)-y(BigInt(0))))+'%'}}/></button>)}</div>
 <div className="ends" dir="ltr"><small>{days[0]}</small><small>{days.at(-1)}</small></div>{pos>=0?details(pos):<small>برای دیدن جزئیات، تاریخ مورد نظر را انتخاب کنید.</small>}</div>
}
type Journey={facility?:string;ends?:string;people?:number;id:string;unit:string|null;group:string;title:string;state:string;latest:string;due?:string;owner?:string;trail:{at:string;title:string;actor:string|null;note?:string;state?:string}[]};
function Journeys({b,d,unit,select,respond}:{b:Building;d:Data;unit:string;select:(id:string)=>void;respond:(id:string)=>void}){
 const [rows,set]=useState<Journey[]|null>(null),[error,fail]=useState(false),[version,reload]=useState(0);
 const [facility,filterFacility]=useState('');
 const [group,pick]=useState(''),[q,search]=useState(''),[actor,by]=useState(''),[limit,more]=useState(20),[focus,only]=useState(false);
 useEffect(()=>{
   let live=true;
   call<{rows:Journey[]}>('journeys',{id:b.id,unit}).then(r=>{if(live)set(r.rows)}).catch(()=>{if(live)fail(true)});
   return ()=>{live=false};
 },[b.id,unit,version]);
 const units=new Map(b.units.map(x=>[x.id,[x.block,'واحد '+x.number].filter(Boolean).join(' • ')]));
 const names=new Map(d.people.map(x=>[x.id,[x.displayName,...new Set(x.memberships.filter(m=>m.buildingId===b.id).map(m=>label(m.role)))].filter(Boolean).join(' • ')]));
 const who=(id?:string|null)=>id?names.get(id)||'حساب بدون نام':'';
 const needs=(x:Journey)=>['ASKING','WAITING','PENDING','RECEIVED','REVIEWING','ASSIGNED','REQUESTED'].includes(x.state);
 const match=(rows||[]).filter(x=>(!focus||needs(x))&&(!actor||x.owner===actor||x.trail.some(t=>t.actor===actor))&&digits([x.title,label(x.state),units.get(x.unit||''),who(x.owner),...x.trail.flatMap(t=>[label(t.title),label(t.state||''),who(t.actor),t.note])].join(' ')).includes(digits(q.trim())));
 const facilities=Array.from(new Set((rows||[]).flatMap(x=>x.facility?[x.facility]:[]))).sort((a,b)=>a.localeCompare(b,'fa'));
 const list=match.filter(x=>(!group||group===x.group)&&(!facility||facility===x.facility));
 const actors=Array.from(new Set((rows||[]).flatMap(x=>[x.owner,...x.trail.map(t=>t.actor)]).filter((v):v is string=>!!v)));
 return <section className="journeys">
 <div className="routeHead"><div><small>{b.name} / {units.get(unit)||'کل ساختمان'}</small><Heading title="مسیر فعالیت‌ها" help="هر پرونده براساس آخرین مرحله ثبت‌شده مرتب شده است. نقش‌ها مربوط به عضویت فعلی هستند. دستور لابی فقط آخرین نسخه را دارد. زمان‌ها به وقت تهران هستند."/></div>
 <button onClick={()=>{fail(false);set(null);reload(version+1)}}>تازه‌سازی سوابق</button></div>
 <div className="tools"><select aria-label="محدوده فعالیت" value={unit} onChange={e=>select(e.target.value)}><option value="">کل ساختمان</option>{b.units.map(u=><option key={u.id} value={u.id}>{units.get(u.id)}</option>)}</select>
 <input type="search" placeholder="واحد، نام، متن یا شماره پیگیری" value={q} onChange={e=>search(e.target.value)}/>
 <select aria-label="فرد درگیر" value={actor} onChange={e=>by(e.target.value)}><option value="">همه افراد</option>{actors.map(a=><option key={a} value={a}>{who(a)}</option>)}</select>
 <button aria-pressed={focus} onClick={()=>only(!focus)}>فقط نیازمند اقدام</button>
 <button onClick={()=>{only(false);by('');search('');pick('');filterFacility('');more(20)}}>پاک کردن فیلترها</button></div>
 {error?<p role="alert">خواندن سوابق ناموفق بود. دوباره تلاش کنید.</p>:!rows?<p role="status">در حال دریافت مسیر فعالیت‌ها…</p>:<>
 <div className="channels">{['','لابی','خدمات','رزرو','مالی',...unit?[]:['شیفت']].map(g=><button key={g} aria-pressed={group===g} onClick={()=>{pick(g);filterFacility("");more(20)}}>{g||'همه پرونده‌ها'} <b>{fmt(g?match.filter(x=>x.group===g).length:match.length)}</b></button>)}</div>
 {group==='رزرو'&&facilities.length>0&&<div className="tools"><label>فضای رزروشده<select value={facility} onChange={e=>{filterFacility(e.target.value);more(20)}}><option value="">همه فضاها</option>{facilities.map(f=><option key={f}>{f}</option>)}</select></label></div>}
 <p role="status">{fmt(list.length)} پرونده • آخرین فعالیت ابتدا</p>
 {!list.length&&<p>با این فیلترها پرونده‌ای پیدا نشد.</p>}
 {list.slice(0,limit).map(x=>{
 const answer=x.trail.find(t=>t.title==='پاسخ واحد');
 return <details className="journey" key={x.group+x.id}>
 <summary><span><small>{x.group} / {units.get(x.unit||'')||'ساختمان'} • {date(x.latest)}</small>
 <b>{x.title}</b>{x.facility&&x.due&&<span className="reservationSlot">{date(x.due)} تا {date(x.ends||null)} • {fmt(x.people||1)} نفر</span>}{answer&&<span>پاسخ واحد • {label(answer.state||'')}</span>}</span>
 <span className={needs(x)?'attention':'badge'}>{label(x.state)}</span></summary>
 {x.owner&&<p>مسئول فعلی • {who(x.owner)}</p>}
 {x.due&&!x.facility&&<p>{x.group==='لابی'?'اعتبار تا':'مهلت رسیدگی'} • {date(x.due)}</p>}
 <ol>{x.trail.map((t,i)=><li key={i}><small>{date(t.at)} {who(t.actor)}</small><b>{label(t.title)} {t.state&&' • '+label(t.state)}</b>{t.note&&<p>{t.note}</p>}</li>)}</ol>
 <div className="tools">{x.unit&&!unit&&<button onClick={()=>select(x.unit!)}>همه فعالیت‌های این واحد</button>}
 {x.group==='خدمات'&&<button onClick={()=>respond(x.id)}>پرونده و رسیدگی</button>}</div>
 </details>})}
 {limit<list.length&&<button onClick={()=>more(limit+20)}>پرونده‌های بیشتر</button>}</>}
 </section>
}
function BuildingDesk({b,d,refresh,now,initial}:{initial:string;b:Building;d:Data;refresh:()=>Promise<void>;now:number}){
 const [data,set]=useState<Detail|null>(null),[err,say]=useState(''),[busy,wait]=useState(false);
 const [caseKey,chooseCase]=useState('');
 const [preview,showUnit]=useState('');
 const [view,change]=useState(initial?4:5),[key,find]=useState(''),[block,wing]=useState(''),[balance,selectBalance]=useState(''),[selected,select]=useState(initial),[kind,category]=useState(''),[status,filter]=useState(''),[from,start]=useState(''),[to,end]=useState(''),[limit,more]=useState(40);
 useEffect(()=>{let live=true;call<Detail>('building',{id:b.id}).then(x=>{if(live)set(x)}).catch(()=>{if(live)say('خواندن اطلاعات ناموفق بود. نشست و ارتباط را بررسی کنید')});return()=>{live=false}},[b]);
 if(!data)return <p role="status">{err||'در حال دریافت دفتر ساختمان…'}</p>;
 const {plan,debts,events,statements,periods}=data;
 const ledger=new Map(debts.map(x=>[x.unit,BigInt(x.amount)]));
 const due=(id:string)=>ledger.get(id)??BigInt(0);
 const units=new Map(b.units.map(x=>[x.id,x]));
 const people=new Map(d.people.map(x=>[x.id,x.displayName]));
 const list=b.units.filter(u=>(!selected||selected===u.id)&&(!block||u.block===block)&&(!balance||balance===(due(u.id)>0?'due':due(u.id)<0?'credit':'zero'))&&[u.number,u.block,u.floor].join(' ').includes(digits(key))).sort((x,y)=>x.floor-y.floor||x.number.localeCompare(y.number,'fa',{numeric:true}));
 const filtered=events.filter(e=>(!caseKey||e.caseId===caseKey)&&(!kind||kind===e.kind)&&(!selected||e.unit===selected)&&(!status||status===e.status)&&(!from||Date.parse(e.at)>=Date.parse(from+'T00:00:00+03:30'))&&(!to||Date.parse(e.at)<=Date.parse(to+'T23:59:59.999+03:30'))&&[label(e.title),e.actor&&people.get(e.actor),e.unit&&units.get(e.unit)?.number].map(x=>digits(x||"")).join(" ").includes(digits(key)));
 const sum=(positive:boolean)=>debts.reduce((v,x)=>v+((BigInt(x.amount)>0)===positive?BigInt(x.amount):BigInt(0)),BigInt(0));
 function open(index:number,unit=''){chooseCase('');change(index);find('');category('');filter('');select(unit);start('');end('');wing('');selectBalance('');more(40);say('')}
 async function save(path:string,payload:object){
   wait(true);say('');
   try{await call(path,payload);await refresh();say('تغییر ثبت شد و در تاریخچه ساختمان قابل مشاهده است.')}
   catch(e){say(e instanceof Error?e.message:'ذخیره ناموفق بود')}finally{wait(false)}
 }
 return <div className="buildingDesk">
 <div className="tools"><button aria-pressed={view===5} onClick={()=>open(5)}>نمای ساختمان</button>{['واحدها','وضعیت مالی','رویدادها','عضویت','مسیر فعالیت‌ها'].map((s,i)=><button key={i} aria-pressed={i===view} onClick={()=>open(i)}>{s}</button>)}</div>
 {view===5&&<>
 <Team b={b} d={d} detail={data} save={save} inspect={id=>{open(2);chooseCase(id);category('درخواست')}}/>
 <Skyline b={b} d={d} large open={uid=>{open(4,uid);requestAnimationFrame(()=>document.querySelector('.unitFocus')?.scrollIntoView({block:'start'}))}}/>
 </>}
 {selected&&units.has(selected)&&<article className="card unitFocus"><strong>{b.name} • {units.get(selected)?.block&&'بلوک '+units.get(selected)?.block+' • '}واحد {units.get(selected)?.number}</strong><p>طبقه {units.get(selected)?.floor} • {units.get(selected)?.areaM2} متر مربع • مانده {money(due(selected))}</p><Team key={selected} b={b} d={d} unit={selected} detail={data} inspect={id=>{open(2,selected);chooseCase(id);category("درخواست")}}/><UnitBills detail={data} id={selected} d={d}/><div className="tools"><button onClick={()=>open(4,selected)}>مسیر فعالیت‌ها و جزئیات</button><button onClick={()=>{open(2,selected);category('گردش واحد')}}>گردش مالی واحد</button><button onClick={()=>{open(0,selected);find(units.get(selected)?.number||'')}}>ویرایش این واحد</button></div></article>}
 <output role="status">{busy?'در حال ثبت…':err}</output>
 {view===4&&<Journeys key={selected} b={b} d={d} unit={selected} select={select} respond={id=>{open(2,selected);chooseCase(id);category('درخواست')}}/>}
 {view!==2&&view!==4&&<><Heading title="نیازمند پیگیری" help="مواردی که در انتظار تصمیم، رسیدگی یا تحویل هستند. با انتخاب هر عدد، همان فهرست را می‌بینید."/>
 <div className="tools">{[['پرداخت','PENDING'],['هزینه','PENDING'],['درخواست','RECEIVED'],['درخواست','ASSIGNED'],['مرسوله','WAITING'],['بازسازی','REQUESTED'],['پارکینگ','باز']].map(([k,s])=>{
 const count=events.filter(e=>e.kind===k&&e.status===s).length;
 return <button key={k+s} disabled={!count} onClick={()=>{open(2);category(k);filter(s)}}>{k} • {label(s)} • {fmt(count)}</button>
 })}{Array.from(new Set(events.filter(e=>e.kind==='رزرو'&&e.status==='PENDING').map(e=>e.title))).map(t=><button key={t} onClick={()=>{open(2);category('رزرو');filter('PENDING');find(t)}}>{t} • منتظر بررسی • {fmt(events.filter(e=>e.title===t&&e.kind==='رزرو'&&e.status==='PENDING').length)}</button>)}</div></>}
 {view===0&&<><Heading title="دفتر واحدها" help="مانده از گردش حساب دریافتنی محاسبه می‌شود. تغییر متراژ روی محاسبات آینده اثر دارد و اسناد قبلی را تغییر نمی‌دهد."/>
 <div className="tools"><input placeholder="شماره، طبقه یا بلوک" value={key} onChange={e=>find(e.target.value)}/>
 <select aria-label="بلوک" value={block} onChange={e=>wing(e.target.value)}><option value="">همه بلوک‌ها</option>{Array.from(new Set(b.units.map(u=>u.block))).map(x=>x&&<option key={x}>{x}</option>)}</select>
 <select aria-label="مانده" value={balance} onChange={e=>selectBalance(e.target.value)}><option value="">همه مانده‌ها</option><option value="due">بدهکار</option><option value="credit">بستانکار</option><option value="zero">تسویه</option></select><button onClick={()=>open(0)}>پاک کردن فیلترها</button></div>
 <p>{fmt(list.length)} واحد از {fmt(b.units.length)}</p>
 {list.slice(0,limit).map(u=><details open={selected===u.id||undefined} key={JSON.stringify(u)} className="card person"><summary>{u.block} • واحد {u.number} • طبقه {fmt(u.floor)} • {fmt(Number(u.areaM2))} متر مربع <b>{due(u.id)>0?'بدهکار '+money(due(u.id)):due(u.id)<0?'بستانکار '+money(-due(u.id)):'تسویه'}</b></summary>
 {d.people.flatMap(x=>x.memberships.filter(m=>m.buildingId===b.id&&m.unit?.id===u.id).map(m=><p key={x.id+m.role}>{label(m.role)} • {x.displayName} <a href={'tel:'+x.contact}><bdi>{x.contact}</bdi></a></p>))}
 <form className="tools" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const val=(k:string)=>digits(String(f.get(k))).trim();
 if(window.confirm('تغییر مشخصات واحد '+u.number+' ذخیره شود؟ اسناد قبلی ثابت می‌مانند.'))void save('unit',{id:u.id,buildingId:b.id,number:val('number'),floor:Number(val('floor')),areaM2:val('areaM2'),block:val('block')||null,version:JSON.stringify([u.number,u.floor,u.block,String(u.areaM2)])})}}>
 {([['number','شماره',u.number],['block','بلوک',u.block||''],['floor','طبقه',String(u.floor)],['areaM2','متراژ',u.areaM2]] as const).map(([field,name,value])=><label key={field}>{name}<input name={field} maxLength={field==='number'?10:40} required={field!=='block'} defaultValue={value}/></label>)}
 <button disabled={busy}>ذخیره مشخصات</button></form>
 <div className="tools"><button onClick={()=>open(4,u.id)}>مسیر فعالیت‌های واحد</button><button onClick={()=>open(2,u.id)}>رویدادهای این واحد</button><button onClick={()=>{open(2,u.id);category('گردش واحد')}}>ریز گردش مالی</button></div>
 <button type="button" aria-expanded={preview===u.id} onClick={()=>showUnit(preview===u.id?'':u.id)}>{preview===u.id?'بستن نمای ساکن':'پیش‌نمایش حساب ساکن'}</button>
 {preview===u.id&&<div className="residentPreview"><b>نمای ساکن • واحد {u.number}</b><small>فقط خواندنی • صورت‌حساب‌های منتشرشده</small>
 <UnitHistory preview building={b.id} id={u.id} data={{bills:statements.filter(s=>s.unitId===u.id&&s.period.publishedAt),ledger:events.filter(e=>e.kind==='گردش واحد'&&e.unit===u.id).map(e=>({unitId:u.id,debitRial:e.status==='بدهکار'?e.amount||'0':'0',creditRial:e.status==='بستانکار'?e.amount||'0':'0',entry:{seq:Number(e.title.split(' ').pop()),createdAt:e.at,kind:e.kind}}))}}/></div>}
 <Heading title="صورت‌حساب‌ها" help="مبلغ اصلی صورتحساب با مانده فعلی واحد متفاوت است."/>
 {statements.filter(x=>x.unitId===u.id).map(x=><p key={x.dueDate+x.period.month}>{fmt(x.period.year)}/{fmt(x.period.month)} • {money(x.amountRial)} • {label(x.status)} • سررسید {date(x.dueDate)}</p>)}</details>)}
 {list.length>limit&&<button onClick={()=>more(limit+40)}>نمایش بیشتر</button>}</>}
 {view===1&&<>{d.financeEnabled&&<FinanceReview key={b.id} building={b.id} platform/>}<Heading title="وضعیت مالی" help="مانده بانک از دفتر کل محاسبه می‌شود. بدهی و اعتبار واحدها جداگانه جمع شده‌اند و با هم تهاتر نشده‌اند."/>
 <div className="tiles">{d.balances.filter(x=>x.id===b.id).map(x=><article className="card" key={x.fund}>{label(x.fund)}<strong>{money(x.amount)}</strong></article>)}
 {[true,false].map(flag=><button className="card" key={String(flag)} onClick={()=>{open(0);selectBalance(flag?'due':'credit')}}>{flag?'طلب از واحدها':'اعتبار واحدها'}<strong>{money(flag?sum(true):-sum(false))}</strong></button>)}</div>
 <div className="tools">{['پرداخت','هزینه','دفتر مالی','تأیید هزینه'].map(k=><button key={k} onClick={()=>{open(2);category(k)}}>{k}</button>)}</div>
 <Heading title="دوره‌های مالی" help="وضعیت باز یا بسته بودن دوره و جمع مبلغ اولیه صورت‌حساب‌ها به ریال."/>
 {periods.map(p=>{const a=statements.filter(x=>x.period.month===p.month&&x.period.year===p.year);return <p key={p.year+'-'+p.month}>{fmt(p.year)}/{fmt(p.month)} • {label(p.status)} • {fmt(a.length)} صورت‌حساب • {money(a.reduce((n,x)=>n+BigInt(x.amountRial),BigInt(0)))}</p>})}</>}
 {view===2&&<><Heading title="رویدادها و پیگیری‌ها" help="هر سطر یک سابقه ثبت‌شده است. برای رکوردهای عملیاتی وضعیت فعلی کنار زمان ایجاد نمایش داده می‌شود. زمان نگهداری، موعد بعدی است. تاریخ فیلتر میلادی است."/>
 <div className="tools"><input placeholder="موضوع، شخص یا شماره واحد" value={key} onChange={e=>find(e.target.value)}/>
 <select aria-label="نوع رویداد" value={kind} onChange={e=>{category(e.target.value);filter('')}}><option value="">همه بخش‌ها</option>{Array.from(new Set(events.map(e=>e.kind))).map(k=><option key={k}>{k}</option>)}</select>
 <select aria-label="وضعیت" value={status} onChange={e=>filter(e.target.value)}><option value="">همه وضعیت‌ها</option>{Array.from(new Set(events.filter(e=>!kind||e.kind===kind).map(e=>e.status))).map(s=>s&&<option key={s} value={s}>{label(s)}</option>)}</select>
 <select aria-label="واحد" value={selected} onChange={e=>select(e.target.value)}><option value="">تمام واحدها</option>{b.units.map(u=><option key={u.id} value={u.id}>{u.number}</option>)}</select>
 <label>از<input type="date" value={from} onChange={e=>start(e.target.value)}/></label><label>تا<input type="date" value={to} onChange={e=>end(e.target.value)}/></label><button onClick={()=>open(2)}>پاک کردن فیلترها</button></div>
 {caseKey&&<button onClick={()=>open(4,selected)}>بازگشت به مسیر فعالیت‌ها</button>}<p>{fmt(filtered.length)} نتیجه</p>
 {filtered.slice(0,limit).map((e,i)=><article key={e.caseId||i} className="card person"><small>{date(e.at)} • {e.kind} {e.unit&&' • واحد '+units.get(e.unit)?.number}</small><p>{label(e.title)} {e.status&&' • '+label(e.status)} {e.amount&&' • '+money(e.amount)}</p>{e.actor&&people.get(e.actor)}
 {e.startAt&&<p>زمان استفاده • {date(e.startAt)} تا {date(e.endAt||null)}</p>}
 {e.caseId&&<p>مهلت {date(e.due||null)} • مسئول {people.get(e.assigned||'')||'تعیین نشده'}</p>}
 {e.caseId&&['RECEIVED','REVIEWING','ASSIGNED'].includes(e.status)&&<details><summary>رسیدگی مدیر کل</summary>
 <form className="tools" onSubmit={ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);if(window.confirm('ثبت در تاریخچه و ارسال اعلان داخلی به گیرنده انتخابی؟'))void save('support',{buildingId:b.id,id:e.caseId,note:f.get('note'),assignee:f.get('assignee'),status:e.status,previous:e.assigned??null})}}>
 <select name="assignee" aria-label="گیرنده"><option value="">پاسخ به درخواست‌کننده</option>{d.people.filter(p=>p.memberships.some(m=>m.buildingId===b.id&&['STAFF','MANAGER','TECHNICIAN'].includes(m.role))).map(p=><option key={p.id} value={p.id}>ارجاع به {p.displayName}</option>)}</select>
 <input name="note" required minLength={5} maxLength={500} placeholder="شرح پیگیری"/><button disabled={busy}>ثبت و اطلاع‌رسانی</button></form></details>}</article>)}
 {filtered.length>limit&&<button onClick={()=>more(limit+40)}>ادامه رویدادها</button>}</>}
 {view===3&&<><Heading title="عضویت ساختمان" help="این اطلاعات برای پیگیری مدیریت است و سطح دسترسی یا صورتحساب را تغییر نمی‌دهد. تاریخ پایان را به میلادی ثبت کنید."/>
 <p>{label(planOf(b,plan))||'بدون طرح'} • {label(stateOf(plan,now))} • {plan?.until?date(plan.until):'پایان ثبت نشده'}</p>
 <form key={plan?.revision} className="tools" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(window.confirm('عضویت '+b.name+' تغییر کند؟'))void save('plan',{id:b.id,tier:f.get('tier'),state:f.get('state'),until:f.get('until')||null,revision:plan?.revision??0})}}>
 <label>طرح<select required name="tier" defaultValue={planOf(b,plan)}><option value="">انتخاب طرح</option>{['FREE','PANJEREH','TALAR','EMARAT'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label>
 <label>وضعیت<select required name="state" defaultValue={plan?.state||''}><option value="">انتخاب وضعیت</option>{['trial','active','paused','expired'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label>
 <label>پایان اعتبار<input type="date" name="until" defaultValue={plan?.until||''}/></label><button disabled={busy}>ثبت عضویت</button></form></>}
 </div>
}

function Motif({edit=false}:{edit?:boolean}){
 return <svg width="52" height="36" viewBox="0 0 52 36" aria-hidden="true" style={{verticalAlign:'middle'}} fill="none" stroke="#edc579" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
 <rect x="3" y="4" width="35" height="23" rx="5" fill="#10595c"/><path d="M4 12h33M9 20l3-3 3 3-3 3z"/>
 {edit?<path fill="#18344d" d="M24 31l2-7L43 7l5 5-17 17zM40 10l5 5"/>:<><rect x="19" y="14" width="30" height="20" rx="5" fill="#1d3256"/><path d="M25 24h17m-5-5 5 5-5 5"/></>}</svg>
}
type PulseData={now:number;seen:{id:string;lastSeenAt:string}[];bills:{unitId:string;dueDate:string;amountRial:string;balance:string}[];events:{b:string;bookingState?:string;u?:string;a?:string;t:string;s:string;amount?:string;id:string}[]};
function Pulse({d,open}:{d:Data;open:(b:string,u:string)=>void}){
 const [data,set]=useState<PulseData|null>(null),[err,error]=useState(false),[mode,view]=useState(0),[site,pick]=useState(''),[role,filter]=useState(''),[q,find]=useState(''),[state,show]=useState(0),[limit,more]=useState(40);
 useEffect(()=>{let live=true,running=false;
 async function read(){if(running||document.hidden)return;running=true;try{const x=await call<PulseData>('pulse');if(live){set(x);error(false)}}catch{if(live){error(true);set(null)}}finally{running=false}}
 void read();const timer=setInterval(read,30000);return()=>{live=false;clearInterval(timer)}
 },[d]);
 if(!data)return <p>{err?'دریافت فعالیت‌ها ناموفق بود':'در حال دریافت فعالیت‌ها…'}</p>;
 const seen=new Map(data.seen.map(x=>[x.id,Date.parse(x.lastSeenAt)])),bills=new Map(data.bills.map(x=>[x.unitId,x]));
 const people=new Map(d.people.map(p=>[p.id,p]));
 const buildings=d.buildings.filter(b=>!site||site===b.id);
 const units=new Map(d.buildings.flatMap(b=>b.units.map(u=>[u.id,u] as const)));
 const recent=(t:string)=>data.now-Date.parse(t)<300000;
 const rows=data.events.filter(e=>!site||site===e.b).filter(e=>!role||people.get(e.a||'')?.memberships.some(m=>m.buildingId===e.b&&m.role===role));
 const feed=rows.filter(e=>digits([e.s,label(e.s),people.get(e.a||'')?.displayName,units.get(e.u||'')?.number,e.id].join(' ')).includes(digits(q)));
 return <section className="watch">
 <style>{`
 .watch .facade{padding:18px;border:1px solid #50899166;background:linear-gradient(155deg,#102746,#104447);border-radius:22px;margin:18px 0;color:#e4f5ef}
 .watch .floor{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 0;border-top:1px solid #78aeae40}
 .watch .floor button{flex:1 1 126px;max-width:220px;border-radius:26px 26px 10px 10px;background:#10253f;color:#fff}
 .watch em{display:inline-block;font-style:normal;background:#40878b45;color:#b5f2e1;padding:1px 8px;border-radius:16px;font-size:.76rem;margin:3px}
 .watch .lamp{display:inline-block;width:10px;height:10px;border-radius:50%;background:#efbf60;margin:4px 8px;animation:lightup 1.8s ease-in-out infinite alternate}
 @keyframes lightup{to{box-shadow:0 0 0 7px #efbf6028;opacity:.65}}
 @media(prefers-reduced-motion:reduce){.watch .lamp{animation:none}}
 .watch .trace{display:block;width:100%;text-align:right;margin:8px 0;overflow-wrap:anywhere}
 .watch .glass{width:42px;float:left}
 `}</style>
 <div className="tools">{['صف اقدامات','نمای ساختمان‌ها'].map((t,i)=><button key={t} aria-pressed={mode===i} onClick={()=>{view(i);find('')}}>{t}</button>)}
 <select aria-label="ساختمان پایش" value={site} onChange={e=>pick(e.target.value)}><option value="">همه ساختمان‌ها</option>{d.buildings.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
 <select aria-label="نقش پایش" value={role} onChange={e=>filter(e.target.value)}><option value="">همه نقش‌ها</option>{Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <input placeholder={mode?'شماره واحد یا نام':'اقدام، شخص یا واحد'} value={q} onChange={e=>find(e.target.value)}/></div>
 <small>به‌روزرسانی هر ۳۰ ثانیه • {date(new Date(data.now).toISOString())} • نور طلایی برای فعالیت ۵ دقیقه اخیر</small>
 {!mode?<><p>۳۰ روز اخیر و پرداخت‌های باز • {fmt(feed.length)} رویداد • نقش فعلی انجام‌دهنده</p>
 {feed.slice(0,limit).map((e,i)=>{const p=people.get(e.a||'');return <button className="trace" key={i} onClick={()=>open(e.b,e.u||'')}>
 {recent(e.t)&&<i className="lamp"/>}{e.amount&&<Motif/>}<b>{label(e.s)} {e.bookingState&&label(e.bookingState)} {e.amount&&money(e.amount)}</b> • {d.buildings.find(b=>b.id===e.b)?.name} {e.u&&' • واحد '+units.get(e.u)?.number}
 <br/><small>{date(e.t)} • {p?.displayName||'بدون نام ثبت‌شده'}</small>{p?.memberships.filter(m=>m.buildingId===e.b).map((m,j)=><em key={j}>{label(m.role)}</em>)}</button>})}
 {feed.length>limit&&<button onClick={()=>more(limit+40)}>نمایش بیشتر</button>}</>:<>
 <div className="tools">{['همه واحدها','فعال ۵ دقیقه','فعال ۳۰ روز','بدون بدهی در سررسید'].map((t,i)=><button key={i} aria-pressed={state===i} onClick={()=>show(i)}>{t}</button>)}</div>
 <p>مبنای حضور، فعالیت حساب عضو در کل برنامه است. مانده در آخرین سررسید منتشرشده شامل اعتبار قبلی هم می‌شود.</p>
 {buildings.map(b=>{
 const members=d.people.flatMap(p=>p.memberships.filter(m=>m.buildingId===b.id).map(m=>({p,m})));

 const last=rows.find(e=>e.b===b.id);
 const cells=b.units.map(u=>{
 const team=members.filter(x=>x.m.unit?.id===u.id&&(!role||duty(x.m)===role));
 const bill=bills.get(u.id),time=Math.max(0,...team.map(x=>seen.get(x.p.id)||0));
 const hot=time>data.now-300000;
 return {u,team,bill,time,hot}
 }).filter(x=>(!role||x.team.length)&&digits([x.u.number,...x.team.map(y=>y.p.displayName)].join(' ')).includes(digits(q))&&[true,x.hot,!!x.time,x.bill&&BigInt(x.bill.balance)<=BigInt(0)][state]);
 return <article key={b.id} className="facade"><GlassWindow className="glass" glass={GLASS.desk}/><Team b={b} d={d}/>
 <h2>{last&&recent(last.t)&&<i className="lamp"/>}{b.name} • {fmt(cells.length)} از {fmt(b.units.length)} واحد</h2>
 {last&&<p>{label(last.s)} {last.bookingState&&label(last.bookingState)} • {date(last.t)}</p>}
 {Array.from(new Set(cells.map(x=>x.u.block))).map(block=><div key={block||'-'}>{block&&<b>بلوک {block}</b>}
 {Array.from(new Set(cells.filter(x=>x.u.block===block).map(x=>x.u.floor))).sort((a,b)=>b-a).map(f=><div key={f} className="floor"><small>طبقه {fmt(f)}</small>
 {cells.filter(x=>x.u.block===block&&x.u.floor===f).map(({u,team,bill,time,hot})=><button key={u.id} onClick={()=>open(b.id,u.id)}>
 {hot&&<i className="lamp"/>}<b>{u.block&&"بلوک "+u.block+" • "}واحد {u.number}</b><br/>{team.map(({p,m},i)=><em key={i} style={{color:hats[duty(m)]}}>{label(duty(m))} {p.displayName}</em>)}
 <small style={{display:'block'}}>{time?'آخرین حضور '+date(new Date(time).toISOString()):'بدون حضور ثبت‌شده در ۳۰ روز'}</small>
 {bill&&<small>شارژ {money(bill.amountRial)} • {date(bill.dueDate)} • مانده {money(bill.balance)}</small>}</button>)}</div>)}</div>)}</article>})}</>}
 </section>
}
function Message({u,b}:{u:Person;b:Building}){
 const pages=['/inbox','/statements','/requests','/booking','/home'];
 const names=['صندوق اعلان‌ها','صورت‌حساب‌ها','درخواست‌ها','تقویم رزروها','خانه'];
 const templates=['پیام تازه‌ای از مدیریت ساختمان دارید.','لطفاً صورت‌حساب این دوره را بررسی کنید.','وضعیت درخواست شما به‌روز شد.','لطفاً زمان رزرو خود را بررسی کنید.','اطلاعات ساختمان به‌روز شد.'];
 const choices=templates.flatMap((t,i)=>i===3?b.facilities.map(f=>({page:i,name:'رزرو '+f.name,text:'لطفاً زمان رزرو «'+f.name+'» را بررسی کنید.'})):[{page:i,name:names[i],text:t}]);
 const [body,write]=useState(''),[page,choose]=useState(0),[sms,channel]=useState(false),[busy,wait]=useState(false),[status,say]=useState('');
 const [review,check]=useState<{nonce:string;expires:number;proof:string}|null>(null);
 const text=body.trim()+(sms?' https://orosi-sandy.vercel.app/app/s/'+page:'');
 async function submit(){
   if(busy||sms||!body.trim())return;
   wait(true);say('');
   const data={buildingId:b.id,userId:u.id,title:body.trim(),link:pages[page]};
   try{
     if(!review)check(await call<{nonce:string;expires:number;proof:string}>('notify',{...data,stage:'review'}));
     else if(window.confirm('ارسال قطعی برای '+(u.displayName||u.contact)+' در '+b.name+'؟')){
       const r=await call<{accepted:number}>('notify',{...data,...review,stage:'send'});
       check(null);write('');say('در صندوق ثبت شد • پذیرش پوش برای '+fmt(r.accepted)+' دستگاه')
     }
   }catch(e){check(null);say(e instanceof Error?e.message:'خطا در ارتباط')}finally{wait(false)}
 }
 return <div className="compose" style={{width:'100%',overflowWrap:'anywhere'}}>
 <b>{b.name} • {u.displayName||u.contact}</b>
 {!review&&<fieldset disabled={busy} style={{minWidth:0,border:0,padding:0}}>
 <div className="tools"><button type="button" aria-pressed={!sms} onClick={()=>channel(false)}>اعلان و پوش</button><button type="button" aria-pressed={sms} onClick={()=>channel(true)}>پیش‌نمایش پیامک</button></div>
 <label>متن آماده <select value="" onChange={e=>{const item=choices[Number(e.target.value)];write(item.text);choose(item.page)}}><option disabled value="">انتخاب متن قابل ویرایش</option>{choices.map((item,i)=><option key={i} value={i}>{item.name}</option>)}</select></label>
 <textarea aria-label="متن پیام" value={body} onChange={e=>write(e.target.value)} maxLength={120} rows={3}/>
 <label>صفحه فرود <select value={page} onChange={e=>choose(Number(e.target.value))}>{names.map((n,i)=><option key={n} value={i}>{n}</option>)}</select></label>
 </fieldset>}
 {(review||sms)&&<div className="card"><strong>{sms?'پیامک • ارسال غیرفعال':'بازبینی اعلان • اعتبار سه دقیقه'}</strong><p>{text}</p>مقصد • {names[page]}</div>}
 {!sms&&<button type="button" disabled={!body.trim()||busy} onClick={()=>void submit()}>{review?'تأیید نهایی و ارسال':'بازبینی پیام'}</button>}
 {review&&<button type="button" disabled={busy} onClick={()=>check(null)}>بازگشت به ویرایش</button>}
 <output role="status">{status}</output></div>
}
const hats:Record<string,string>={BOARD:'#ebbd63',MANAGER:'#74dcce',ACCOUNTANT:'#91baff',LOBBY:'#c6a0ff',GUARD:'#ff937e',TECHNICIAN:'#f1a4cf',STAFF:'#b4d779',ADMIN:'#e6e1c6',OWNER:'#b2cddd',TENANT:'#76d2fa',PROXY:'#e6ab88'};
const duty=(m:Person['memberships'][number])=>m.role==='LOBBY'&&m.guardDuty?'GUARD':m.role;
const openStatus=(s:string)=>['RECEIVED','ASSIGNED','REVIEWING'].includes(s);
function Team({b,d,unit,detail,save,inspect}:{b:Building;d:Data;unit?:string;detail?:Detail;save?:(path:string,payload:object)=>Promise<void>;inspect?:(id:string)=>void}){
 const [chosen,select]=useState(''),[group,choose]=useState(''),[search,find]=useState(''),[max,more]=useState(20);
 const all=d.people.flatMap(u=>u.memberships.filter(m=>m.buildingId===b.id&&(unit?m.unit?.id===unit:true)).map(m=>({u,m,role:duty(m)})));
 const list=all.filter(x=>(unit||(!group?['BOARD','ACCOUNTANT','MANAGER'].includes(x.role):group===x.role))&&[x.u.displayName,x.m.unit?.number,x.u.contact].join(' ').includes(digits(search)));
 const active=list.find(x=>x.m.id===chosen),p=active?.u;
 const jobs=d.requests.filter(x=>x.buildingId===b.id&&openStatus(x.status));
 const assigned=(id:string)=>jobs.filter(x=>x.assigneeId===id);
 const approvals=(id:string,role:string)=>(detail?.checks||[]).filter(x=>x.roles.includes(role)&&x.makerId!==id&&!x.approvals.some(a=>a.approverId===id));
 const personal=p?assigned(p.id):[];
 const payments=p&&active&&['ADMIN','ACCOUNTANT'].includes(active.role)?d.pending.filter(x=>x.buildingId===b.id&&x.makerId!==p.id):[];
 const history=p?detail?.events.filter(x=>x.actor===p.id&&x.kind!=='اعضا')||[]:[];
 return <div className="team">
 {detail&&!unit&&<><div className="tools roleRail">{['',...Object.keys(hats)].map(k=>{
 const n=all.filter(x=>k?x.role===k:['MANAGER','BOARD','ACCOUNTANT'].includes(x.role)).length;
 return <button key={k} aria-pressed={k===group} style={{borderColor:hats[k]}} onClick={()=>{choose(k);select('');find('');more(20)}}>{k?label(k):'مسئولان'} • {fmt(n)}</button>
 })}</div>
 <input placeholder="نام، تلفن یا شماره واحد" value={search} onChange={e=>{find(e.target.value);select('')}}/>
 <small> • {fmt(jobs.filter(x=>!x.assigneeId).length)} درخواست بدون مسئول</small></>}
 <div className="tools">{!list.length&&<small>{unit?'عضوی ثبت نشده':'کسی در این گروه پیدا نشد'}</small>}
 {list.slice(0,max).map(({u,role,m})=>{
 const open=assigned(u.id).length,checks=approvals(u.id,role).length;
 return <button type="button" className="identity" style={{borderColor:hats[role],background:'linear-gradient(120deg,'+hats[role]+'22,#0d2439)'}} key={m.id} aria-expanded={chosen===m.id} aria-controls={chosen===m.id?'member-'+m.id:undefined} onClick={()=>select(previous=>previous===m.id?'':m.id)}>
 <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="17" fill="#143951" stroke={hats[role]}/><circle cx="18" cy="13" r="5" fill={hats[role]}/><path d="M7 28Q18 10 29 28Q18 36 7 28" fill={hats[role]}/></svg>
 <span><b style={{color:hats[role]}}>{label(role)} {m.unit?.number}</b><br/>{u.displayName||'بدون نام'}{open+checks>0&&<small> • {fmt(open)} پرونده، {fmt(checks)} هزینه</small>}</span></button>})}</div>
 {list.length>max&&<button onClick={()=>more(max+20)}>افراد بیشتر</button>}
 {p&&active&&<article key={active.m.id} id={'member-'+active.m.id} className="card dossier"><strong>{p.displayName} • {label(active.role)}</strong> <a className="memberCall" href={'tel:'+(p.contact || p.phone)} dir="ltr"><bdi>{p.contact || p.phone}</bdi></a>
 <p>عضویت حساب {date(p.createdAt)} • آخرین فعالیت حساب {date(p.lastSeenAt)}</p>
 {p.memberships.filter(m=>m.buildingId===b.id).map(m=><span key={m.id} style={{color:hats[duty(m)]}}> {label(duty(m))} {m.unit&&[b.units.find(x=>x.id===m.unit?.id)?.block,'واحد '+m.unit.number].join(' ')} </span>)}
 {detail&&<>
 {active.m.role==='LOBBY'&&save&&<button onClick={()=>{if(window.confirm('تغییر عنوان کاری '+p.displayName+' به '+(active.m.guardDuty?'لابی':'حراست')+'؟ سطح دسترسی لابی ثابت می‌ماند.'))void save('duty',{id:active.m.id,buildingId:b.id,guardDuty:!active.m.guardDuty})}}>{active.m.guardDuty?'تعیین عنوان لابی':'تعیین عنوان حراست'}</button>}
 <h3>پرونده‌های ارجاعی • {fmt(personal.length)}</h3>
 {personal.map(x=><button key={x.id} onClick={()=>inspect?.(x.id)}>پیگیری {fmt(x.number)} • {x.title} • {label(x.status)} • مهلت {date(x.dueAt)}</button>)}
 <h3>صف مشترک بررسی • {fmt(approvals(p.id,active.role).length+payments.length)}</h3>
 <small>موارد قابل بررسی برای این نقش، جدا از ارجاع شخصی</small>
 {approvals(p.id,active.role).map(x=><details key={x.id}><summary>{x.title} • {money(x.amountRial)}</summary>تأییدهای ثبت‌شده {fmt(x.approvals.filter(a=>a.decision==='APPROVED').length)} از {fmt(x.required)} • ثبت‌کننده {d.people.find(u=>u.id===x.makerId)?.displayName}</details>)}
 {payments.map(x=><details key={x.id}><summary>پرداخت واحد {b.units.find(u=>u.id===x.unitId)?.number} • {money(x.amountRial)}</summary>{date(x.createdAt)} • مرجع {x.bankReference}</details>)}
 <h3>آخرین اقدامات این حساب در ساختمان</h3>
 {!history.length&&<small>اقدامی ثبت نشده است.</small>}
 {history.slice(0,12).map((e,i)=><p key={i}>{date(e.at)} • {e.kind} • {label(e.title)} {label(e.status)} {e.unit&&'واحد '+b.units.find(u=>u.id===e.unit)?.number} {e.amount&&money(e.amount)}</p>)}
 </>}
 <details><summary>ارسال پیام</summary><Message u={p} b={b}/></details></article>}</div>
}
const lights:Record<string,string>={PAID:'#72e3bf',OVERDUE:'#ff9192',PARTIAL:'#ceb2ff',DUE:'#ffc86f',NONE:'#9db2c7',PENDING:'#7fcdff'};
const descriptionsFa:Record<string,string>={PAID:'پرداخت شده',OVERDUE:'معوق',PARTIAL:'پرداخت ناقص',DUE:'پرداخت نشده',NONE:'بدون صورتحساب',PENDING:'در انتظار بررسی'};
function Skyline({b,d,open,large=false}:{b:Building;d:Data;open:(id:string)=>void;large?:boolean}){
 const [status,choose]=useState(''),[block,wing]=useState(''),[number,find]=useState('');
 const blocks=Array.from(new Set(b.units.map(u=>u.block))).sort();
 const waiting=new Set(d.pending.filter(p=>p.buildingId===b.id).map(p=>p.unitId));
 const matches=(id:string,k:string)=>!k||(k==='PENDING'?waiting.has(id):(d.billState[id]||'NONE')===k);
 const picked=b.units.filter(u=>(!block||u.block===block)&&u.number.includes(digits(number)));
 const count=(k:string)=>picked.filter(u=>matches(u.id,k)).length;
 return <section className={large?'elevation full':'elevation'}>
 {large&&<><Heading title="نمای ساختمان" help="رنگ هر واحد از صورتحساب‌های منتشرشده می‌آید. معوق بر وضعیت سایر دوره‌ها اولویت دارد. نقطه آبی رسیدی است که هنوز بررسی نشده و ممکن است همراه بدهی باشد."/>
 <div className="tools"><select aria-label="بلوک نمای ساختمان" value={block} onChange={e=>wing(e.target.value)}><option value="">همه بلوک‌ها</option>{blocks.map(v=>v&&<option key={v}>{v}</option>)}</select>
 <input placeholder="یافتن شماره واحد" value={number} onChange={e=>find(e.target.value)}/>
 <button onClick={()=>{choose('');wing('');find('')}}>بازنشانی نما</button></div></>}
 <div className="billKeys">{Object.keys(lights).map(k=>(large||count(k)>0)&&<button key={k} aria-pressed={status===k} onClick={()=>choose(status===k?'':k)} style={{color:lights[k]}}>{descriptionsFa[k]} · {fmt(count(k))}</button>)}</div>
 {count(status)===0&&<p>واحدی با این شرایط پیدا نشد.</p>}
 <div className="windows">
 {blocks.map(v=>{
 const list=picked.filter(u=>u.block===v);
 if(!list.some(u=>matches(u.id,status)))return null;
 const floors=Array.from(new Set(list.map(u=>u.floor))).sort((a,b)=>b-a);
 return <section key={String(v)} className="tower">
 <header>{v?'بلوک '+v:blocks.length>1?'بلوک نامشخص':b.name} • {fmt(floors.length)} طبقه</header>
 {floors.map(f=><div key={f} className="storey">
 <small title={'طبقه '+f}>{fmt(f)}</small>
 {list.filter(u=>u.floor===f).sort((a,b)=>a.number.localeCompare(b.number,'fa',{numeric:true})).map(u=>{
 const k=d.billState[u.id]||'NONE',info=[b.name,v?'بلوک '+v:'','طبقه '+f,'واحد '+u.number,descriptionsFa[k],waiting.has(u.id)?'رسید در انتظار':''].join(' ');
 return <button disabled={!matches(u.id,status)} key={u.id} aria-label={info} title={info} onClick={()=>open(u.id)} style={{color:lights[k]}}>
 <svg viewBox="0 0 36 32" width="32" aria-hidden="true"><path d="M2 31V15Q2 6 18 1Q34 6 34 15V31Z" fill="currentColor" fillOpacity=".23" stroke="currentColor"/><path d="M3 16H33M18 1V31M9 30V16L18 6L27 16V30M3 16L18 29L33 16" fill="none" stroke="currentColor" strokeWidth=".9"/><path d="M18 10l5 6-5 6-5-6Z" fill="currentColor"/></svg>
 <bdi>{u.number}</bdi>{waiting.has(u.id)&&<i/>}</button>})}</div>)}
 <footer><span/><span/><span/></footer></section>})}</div>
 </section>
}
function UnitBills({detail,d,id}:{detail:Detail;d:Data;id:string}){
 const list=detail.statements.filter(a=>a.unitId===id&&a.period.publishedAt&&Date.parse(a.period.publishedAt)<=d.asOf).sort((a,b)=>Date.parse(b.dueDate)-Date.parse(a.dueDate));
 return <section className="unitBills"><h3>وضعیت صورتحساب‌ها • {descriptionsFa[d.billState[id]||'NONE']}</h3>
 {d.pending.filter(p=>p.unitId===id).map(p=><p key={p.id}>رسید در انتظار بررسی • {money(p.amountRial)} • {p.bankReference} • {date(p.createdAt)}</p>)}
 {list.map(a=><details key={a.id}><summary>{fmt(a.period.year)}/{fmt(a.period.month)} • {money(a.amountRial)} • {label(a.status)} {a.status!=='PAID'&&a.status!=='OVERDUE'&&Date.parse(a.dueDate)<d.asOf&&' • گذشته از سررسید'}</summary>
 انتشار {date(a.period.publishedAt)} • سررسید {date(a.dueDate)} • شناسه <bdi>{a.id}</bdi></details>)}
 </section>
}
export default function Desk(){
 const [target,aim]=useState('');
  const [channel,cluster]=useState('');
  const clusters:Record<string,string[]>={'ساکنان و مالکان':['TENANT','OWNER','PROXY'],'مدیریت و مالی':['MANAGER','ACCOUNTANT','BOARD','ADMIN'],'لابی و خدمات':['LOBBY','STAFF','TECHNICIAN']};
  const [queue,show]=useState(-1);
  const [metric,plot]=useState(-1),[range,period]=useState(30),[membership,restrict]=useState(''),[samples,sample]=useState<number[]>([]);
  const [segment,group]=useState(''),[page,turn]=useState(0);

  const [loginName,remember]=useState('');
  const [d,set]=useState<Data|null>(null),[note,say]=useState(''),[tab,go]=useState(0),[id,pick]=useState(''),[q,search]=useState(''),[role,filter]=useState(''),[region,locate]=useState(''),[hour,when]=useState(-1),[busy,wait]=useState(false);
  async function run(job:()=>Promise<void>){
    wait(true);say('');
    try{await job()}catch(e){if(e instanceof ApiError && e.status===401)set(null);say(e instanceof Error?e.message:'خطا در ارتباط')}finally{wait(false)}
  }
  async function refresh(){const next=await call<Data>('overview');sample(xs=>[...xs,next.ms].slice(-30));set(next)}
  useEffect(()=>{let live=true;call<Data>('overview').then(x=>{if(live){set(x);sample([x.ms])}}).catch(e=>{if(live && e.status!==401)say('ارتباط با سرور برقرار نشد')});return()=>{live=false}},[]);
  useEffect(()=>{
    if(!d)return;
    const timeout=window.setTimeout(()=>{set(null);say('برای حفظ امنیت دوباره وارد شوید')}, 60*60*1000);
    return ()=>window.clearTimeout(timeout);
  },[d]);
  if(!d)return <main className="desk gate"><form className="card royal" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(async()=>{sample([]);await call('login',{username:f.get('username'),password:f.get('password')});await refresh()})}}>
    <Mark className="seal"/><h1>مدیریت کل اُرُسی</h1><p>ورود اختصاصی مدیر سامانه</p>
    <label>نام کاربری<input required autoComplete="username" dir="ltr" name="username" defaultValue={loginName} autoCapitalize="none" spellCheck={false}/></label>
    <label>گذرواژه<input required type="password" name="password" dir="ltr" autoComplete="current-password"/></label>
    <button className="btn" disabled={busy}>ورود به داشبورد</button><output role="status">{note}</output><small>حروف بزرگ و کوچک نام کاربری و گذرواژه را بررسی کنید. اگر رمز را تغییر داده‌اید، رمز ذخیره‌شده مرورگر را جایگزین کنید.</small><a href="/app">بازگشت به ورودی ساختمان</a></form></main>;
  const {people,buildings,events,flows,asOf:now}=d;
  const building=buildings.find(b=>b.id===id);
  const current=(s:string|null)=>!!s&&Date.parse(s)>now-30*86400000;
  const members=(key:string)=>people.filter(u=>!key||u.memberships.some(m=>m.buildingId===key));
  const scoped=members(id);
  const active=(u:Person)=>current(u.lastSeenAt);
  const total=(key:string)=>d.balances.filter(x=>!key||key===x.id).reduce((sum,x)=>sum+BigInt(x.amount),BigInt(0));
  const nav=(i:number,key='')=>{window.scrollTo(0,0);aim('');cluster('');show(-1);plot(-1);restrict('');pick(key);go(i);group('');turn(0);search('');filter('');when(-1);locate('');say('')};
  function edit(x:Building|Person){
    const user='displayName' in x;
    const previous=user?x.displayName:x.name;
    const name=window.prompt(user?'نام نمایشی حساب در همه ساختمان‌ها':'نام ساختمان',previous||'')?.trim();
    if(name && name!==previous&&window.confirm((previous||'بدون نام')+' ← '+name+' • تغییر ثبت شود؟'))void run(async()=>{await call('edit',{type:user?'user':'building',id:x.id,name,previous});await refresh();say('تغییر در سابقه ثبت شد')})
  }
  const peopleById=new Map(people.map(u=>[u.id,u]));
  const localHour=(s:string)=>{const t=new Date(Date.parse(s)+12600000);return ((t.getUTCDay()+1)%7)*24+t.getUTCHours()};
  const hits=events.filter(e=>!id||peopleById.get(e.userId)?.memberships.some(m=>m.buildingId===id));
  const counts=Array<number>(168).fill(0);
  const areas=new Map<string,number>();
  for(const hit of hits){counts[localHour(hit.createdAt)]++;const key=hit.region||'?';areas.set(key,(areas.get(key)||0)+1)}
  const peak=Math.max(...counts,1);
  const menu=(i:number)=> <button key={i} aria-pressed={tab===i} onClick={()=>nav(i)}>{tabs[i]}</button>;
  const matches=scoped.filter(u=>(!channel||u.memberships.some(m=>(!id||id===m.buildingId)&&clusters[channel].includes(m.role)))&&(segment==='first'||segment==='repeat'?current(u.createdAt)&&hits.filter(x=>x.userId===u.id).length>=(segment==='first'?1:2):segment==='new'?current(u.createdAt):segment==='active'?active(u):segment==='idle'?!active(u):true)&&(!role||u.memberships.some(m=>m.role===role&&(!id||m.buildingId===id)))&&[u.phone,u.contact,u.displayName,u.phone.replace('+98','0')].join(' ').includes(q));
  const days=Array.from({length:range},(_,i)=>now-(range-1-i)*86400000);
  const local=(ts:number)=>new Date(ts+12600000).toISOString().slice(0,10);
  const dateLabels=days.map(t=>new Date(t).toLocaleDateString('fa-IR',{timeZone:'Asia/Tehran',month:'short',day:'numeric'}));
  const scopedRows=<T extends {buildingId:string},>(xs:T[])=>xs.filter(x=>!id||id===x.buildingId);
  const incoming=scopedRows(d.requests).filter(x=>current(x.createdAt));
  const pending=scopedRows(d.pending);
  const invites=scopedRows(d.invites);
  const accepted=invites.filter(x=>x.usedAt);
  const activeCases=scopedRows(d.requests).filter(x=>['RECEIVED','REVIEWING','ASSIGNED'].includes(x.status));
  const history=metric===3?samples.map(x=>BigInt(x)):metric<0?[]:days.map(t=>{
    const same=(s:string)=>local(Date.parse(s))===local(t);
    if(metric>=6)return BigInt([pending,incoming,invites,accepted][metric-6].filter(x=>same(x.createdAt)).length);
    if(metric===0)return BigInt(scoped.filter(u=>same(u.createdAt)).length);
    if(metric===1)return BigInt(scoped.filter(u=>u.lastSeenAt&&same(u.lastSeenAt)).length);
    if(metric===2)return d.flows.reduce((v,f)=>((!id||id===f.entry.buildingId)&&local(Date.parse(f.entry.createdAt))>local(t))?v-BigInt(f.debitRial)+BigInt(f.creditRial):v,total(id));
    if(metric===4)return BigInt(hits.filter(e=>same(e.createdAt)).length);
    return BigInt(buildings.filter(x=>local(Date.parse(x.createdAt))<=local(t)).length)
  });
  const descriptions=['حساب‌های ساخته‌شده در هر روز، مستقل از تاریخ افزودن به ساختمان','زمان آخرین حضور اعضا در کل سامانه. توزیع آخرین حضور، شمارش کاربران فعال تاریخی نیست.','مانده بانک تا انتهای هر روز بر مبنای تاریخ ثبت سند، به ریال','زمان خواندن اطلاعات در سرور در هر بار تازه‌سازی همین نشست','ورودهای ثبت‌شده اعضا در کل سامانه به وقت تهران. ثبت از زمان فعال‌سازی شروع شده است.','تعداد تجمعی ساختمان‌های فعلی بر مبنای تاریخ ایجاد','پرداخت‌های هنوز در انتظار، بر اساس روز ثبت. موارد قدیمی‌تر از نمودار در جمع هستند.','تعداد درخواست‌های ایجادشده در روز','دعوت‌های صادرشده در روز','دعوت‌های استفاده‌شده، بر اساس روز صدور در ۳۰ روز اخیر'];
  const overdue=activeCases.filter(x=>Date.parse(x.dueAt)<now);
  const queues=['در انتظار بررسی مالی','درخواست باز','گذشته از مهلت','پذیرش دعوت • ۳۰ روز'];
  const values=[money(pending.reduce((v,p)=>v+BigInt(p.amountRial),BigInt(0))),fmt(activeCases.length),fmt(overdue.length),invites.length?fmt(Math.round(100*accepted.length/invites.length))+'٪':'بدون دعوت'];
  function reveal(k:number){
    plot(-1);show(queue===k?-1:k);
    if(queue!==k)requestAnimationFrame(()=>document.querySelector<HTMLElement>('.desk .drill')?.focus());
  }
  function records(k:number,index=-1){
    const same=(s:string)=>index<0||local(Date.parse(s))===local(days[index]);
    const site=(key:string)=>buildings.find(b=>b.id===key);
    const unit=(x:{buildingId:string;unitId:string|null})=>{
      const b=site(x.buildingId),u=b?.units.find(t=>t.id===x.unitId);
      return [b?.name,u?.block,u?'واحد '+u.number:''].filter(Boolean).join(' • ');
    };
    const who=(uid:string|null)=>{const u=peopleById.get(uid||'');return u?[u.displayName,u.contact].filter(Boolean).join(' • '):'نامشخص'};
    const annotate=(kind:string,x:{id:string;buildingId:string;unitId:string|null},previous:string|null,title:string)=>{
      const value=window.prompt(title,previous||'')?.trim();
      if(value&&value!==previous&&value.length<=100&&window.confirm([unit(x),title,(previous||'خالی')+' ← '+value,'تغییر ثبت شود؟'].join('\n')))
        void run(async()=>{await call('annotation',{kind,id:x.id,buildingId:x.buildingId,previous,value});await refresh();say('تغییر ثبت شد')});
      if(value&&value.length>100)say('حداکثر ۱۰۰ نویسه مجاز است');
    };
    const rows:DeskRow[]=[];
    let extra='';
    if(k===6){
      const list=pending.filter(p=>same(p.createdAt));
      extra=money(list.reduce((v,x)=>v+BigInt(x.amountRial),BigInt(0)));
      for(const x of list)rows.push({key:x.id,subject:unit(x),category:x.source==="STAFF"?"دفتر":"ساکن",detail:money(x.amountRial),title:[unit(x),money(x.amountRial),x.bankReference,who(x.makerId)].join(' • '),body:<>
        <p>{who(x.makerId)}</p><p>شناسه پرداخت {x.id} • مرجع بانکی {x.bankReference}</p>
        <p>ثبت {date(x.createdAt)} • تاریخ پرداخت {date(x.paidOn)} • {x.source==='STAFF'?'دفتر':'ساکن'} • {x.receiptMime?'رسید ضمیمه دارد':'بدون پیوست'}</p>
        <p>توضیحات {x.memo||'—'}</p><button disabled={busy} onClick={()=>annotate('payment',x,x.memo,'ویرایش توضیحات پرداخت '+x.bankReference)}><Motif/>ویرایش توضیحات پرداخت</button></>});
    }else if([7,10,11].includes(k)){
      for(const x of (k===7?incoming:k===10?activeCases:overdue).filter(x=>same(x.createdAt))){
        rows.push({key:x.id,subject:unit(x)+' • '+x.title,category:label(x.status),detail:date(x.dueAt),title:[unit(x),'پیگیری '+fmt(x.number),x.title,label(x.status),who(x.requesterId)].join(' • '),body:<>
          <p>{x.title}</p><p>{x.body}</p><p>ثبت {date(x.createdAt)} • مهلت {date(x.dueAt)} • مسئول {who(x.assigneeId)}</p>
          {activeCases.includes(x)&&<form className="tools" onSubmit={ev=>{
            ev.preventDefault();const form=ev.currentTarget,f=new FormData(form),assignee=String(f.get('assignee')||''),note=String(f.get('note')||'').trim();
            if(window.confirm([unit(x),x.title,who(assignee||x.requesterId),note,'ثبت و ارسال اعلان داخلی؟'].join('\n')))void run(async()=>{
              await call('support',{buildingId:x.buildingId,id:x.id,status:x.status,previous:x.assigneeId,note,assignee});form.reset();await refresh();say('پیگیری ثبت شد')
            })
          }}><select name="assignee" aria-label="گیرنده پاسخ"><option value="">پاسخ به درخواست‌کننده</option>{people.filter(u=>u.memberships.some(m=>m.buildingId===x.buildingId&&['STAFF','MANAGER','TECHNICIAN'].includes(m.role))).map(u=><option key={u.id} value={u.id}>{who(u.id)}</option>)}</select>
          <input name="note" required minLength={5} maxLength={500} placeholder="شرح پیگیری"/><button disabled={busy}>پاسخ یا ارجاع</button></form>}</>});
      }
    }else if(k===8||k===9){
      const list=(k===8?invites:accepted).filter(x=>same(x.createdAt));
      extra='پذیرفته شده '+fmt(list.filter(x=>x.usedAt).length)+' از '+fmt(list.length);
      for(const x of list){
        const valid=!x.usedAt&&Date.parse(x.expiresAt)>now;
        rows.push({key:x.id,subject:unit(x)+" • "+(x.displayName||x.phone),category:x.usedAt?"پذیرفته شده":valid?"در انتظار":"منقضی",detail:label(x.role),title:[unit(x),x.displayName,x.phone,label(x.role),x.usedAt?'پذیرفته شده':valid?'در انتظار':'منقضی'].join(' • '),body:<>
          <p>{x.phone} • دعوت‌کننده {who(x.invitedById)} • صدور {date(x.createdAt)} • انقضا {date(x.expiresAt)} • پذیرش {date(x.usedAt)}</p>
          {valid&&<button disabled={busy} onClick={()=>annotate('invite',x,x.displayName,'نام دعوت‌شده '+x.phone)}>ویرایش نام دعوت‌شده</button>}</>});
      }
    }else if(k===2){
      const lines=scopedRows(flows.map(f=>({...f,buildingId:f.entry.buildingId}))).filter(f=>same(f.entry.createdAt));
      const net=lines.reduce((v,f)=>v+BigInt(f.debitRial)-BigInt(f.creditRial),BigInt(0));
      extra='ابتدای روز '+money(history[index]-net)+' • خالص گردش '+money(net)+' • پایان روز '+money(history[index]);
      lines.forEach((f,i)=>rows.push({key:String(i),subject:"سند "+fmt(f.entry.seq),category:site(f.buildingId)?.name||"نامشخص",detail:f.entry.memo,title:site(f.buildingId)?.name+' • سند '+fmt(f.entry.seq)+' • '+f.entry.memo,body:<p>{date(f.entry.createdAt)} • بدهکار {money(f.debitRial)} • بستانکار {money(f.creditRial)}</p>}));
    }else if(k===3){
      extra='زمان خواندن داده • '+fmt(samples[index])+' میلی‌ثانیه';
    }else if(k===5){
      for(const b of buildings.filter(b=>local(Date.parse(b.createdAt))<=local(days[index])))rows.push({key:b.id,subject:b.name,category:b.city||"نامشخص",detail:fmt(b.units.length),title:b.name,body:<><p>{date(b.createdAt)} • {fmt(b.units.length)} واحد</p><button onClick={()=>nav(1,b.id)}>مشاهده ساختمان</button></>});
    }else{
      const list=k===4?hits.filter(x=>same(x.createdAt)):scoped.flatMap(u=>{const t=k===0?u.createdAt:u.lastSeenAt;return t&&(index<0?current(t):same(t))?[{userId:u.id,createdAt:t,region:null}]:[]});
      list.forEach((x,i)=>{const u=peopleById.get(x.userId);rows.push({key:String(i),subject:who(x.userId),category:(u?.memberships.filter(m=>!id||m.buildingId===id).map(m=>label(m.role)).join("، ")||"بدون نقش"),detail:date(x.createdAt),title:who(x.userId)+' • '+date(x.createdAt),body:<><p>{x.region} {u?.memberships.filter(m=>!id||id===m.buildingId).map(m=>site(m.buildingId)?.name+' • '+label(m.role)).join('، ')}</p>{u&&<button onClick={()=>edit(u)}>ویرایش نام حساب</button>}</>})});
    }
    const heading=['حساب‌های جدید','اعضای فعال در ۳۰ روز','گردش بانک','زمان پاسخ','ورودهای موفق','ساختمان‌ها','پرداخت‌های در انتظار','درخواست‌های تازه','دعوت‌ها و وضعیت پذیرش','دعوت‌های پذیرفته‌شده','درخواست‌های باز','درخواست‌های گذشته از مهلت'][k];
    const labels=k===6?['ساختمان و واحد','ثبت‌کننده','مبلغ']:k===2?['سند','ساختمان','شرح']:k===5?['ساختمان','شهر','واحدها']:[7,10,11].includes(k)?['ساختمان و موضوع','وضعیت','مهلت']:[8,9].includes(k)?['واحد و گیرنده','وضعیت','نقش']:['حساب','نقش',k===0?'زمان ثبت':'زمان حضور'];
    return <Records heading={heading+(index>=0&&k!==3?' • '+dateLabels[index]:'')} labels={labels} close={index<0?()=>show(-1):undefined} key={[id,k,index,range].join('/')} rows={rows} extra={extra} technical={k===3}/>;
  }
  return <main className="desk"><style>{`.desk .paneMini{display:block;width:21px;height:26px;margin:auto}.desk .windows button:hover,.desk .windows button:focus-visible{outline:2px solid #7be9ce}.desk .team button{font-size:.82rem}.desk .compose select{max-width:100%}`}</style>
    <aside><Mark className="seal"/><h2>اُرُسی • مدیریت کل</h2>{menu(0)}
    <MenuGroup title="پیگیری و عملیات">
      <button onClick={()=>{nav(0);requestAnimationFrame(()=>document.getElementById('site-inbox')?.focus())}}>درخواست‌های سایت</button>
      <button aria-pressed={tab===7} onClick={()=>nav(7)}>نبض ارسی</button>{menu(4)}
    </MenuGroup>
    <MenuGroup title="ساختمان و اعضا">{menu(1)}{menu(3)}{menu(2)}</MenuGroup>
    <MenuGroup title="سامانه و امنیت">{menu(5)}
      <button aria-pressed={tab===6} onClick={()=>nav(6)}>تغییر اطلاعات ورود</button>
    </MenuGroup>
    <button onClick={()=>run(refresh)}>تازه‌سازی</button><button onClick={()=>run(async()=>{await call('logout',{});set(null);nav(0)})}>خروج امن</button></aside>
    <section><small>مرکز مدیریت  /  {(tabs[tab]||(tab===7?'نبض ارسی':'امنیت حساب'))}  {building&&' / '+building.name}</small>
    <h1>{building?.name||(tabs[tab]||(tab===7?'نبض ارسی':'امنیت حساب'))} <Info text={['برای مشاهده روند، مقدار شاخص را انتخاب کنید.','روی ساختمان بزنید و اطلاعات واحدها، اسناد و سابقه را ببینید.','نام، تلفن، نقش یا ساختمان را محدود کنید. تغییر تماس شماره ورود را عوض نمی‌کند.','موقعیت ساختمان را روی نقشه ثبت کنید. آمار ورود از استان شبکه جداگانه محاسبه می‌شود.','اعلان در صندوق ثبت می‌شود. پوش به اجازه دستگاه نیاز دارد.','زمان پاسخ مربوط به خواندن داده است و تأخیر شبکه را شامل نمی‌شود.','پس از ذخیره دوباره وارد شوید.','صف فعالیت‌ها و وضعیت واحدها بر اساس آخرین اطلاعات ثبت‌شده.'][tab]}/></h1><output role="status">{busy?'در حال پردازش…':note}</output>
    {building&&<div className="tools"><button onClick={()=>nav(1)}>همه ساختمان‌ها</button>{[1,2,3,4].map(i=><button key={i} onClick={()=>nav(i,id)}>{i===1?'جزئیات':tabs[i]}</button>)}<button onClick={()=>edit(building)}><Motif edit/>ویرایش نام</button></div>}
    {tab===0&&!building&&<><LeadInbox key={d.asOf}/></>}
    {tab===7&&<Pulse d={d} open={(bid,uid)=>{nav(1,bid);aim(uid);window.scrollTo(0,0)}}/>}
 {tab===6&&<form className="card" onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      if(f.get('next')!==f.get('confirm'))return say('تکرار گذرواژه یکسان نیست');
      void run(async()=>{
        await call('credentials',{username:f.get('username'),current:f.get('current'),next:f.get('next')});
        remember(String(f.get('username')));set(null);nav(0);say('اطلاعات تغییر کرد. با اطلاعات جدید وارد شوید.');
      });
    }}>
    <Heading title="تغییر اطلاعات ورود" help="این تغییر فقط روی مدیر کل اثر دارد. همه نشست‌های مدیر کل بسته می‌شوند."/>
    <label>نام کاربری<input dir="ltr" name="username" required autoComplete="username" defaultValue={d.username} minLength={3} maxLength={48}/></label>
    <small>۳ تا ۴۸ نویسه شامل حروف انگلیسی، عدد، نقطه، خط تیره و زیرخط</small>
    <label>گذرواژه فعلی<input dir="ltr" name="current" required type="password" autoComplete="current-password"/></label>
    <label>گذرواژه جدید<input dir="ltr" name="next" required type="password" autoComplete="new-password" minLength={12} maxLength={256}/></label>
    <small>حداقل ۱۲ نویسه و متفاوت از گذرواژه فعلی</small>
    <label>تکرار گذرواژه جدید<input dir="ltr" name="confirm" required type="password" autoComplete="new-password" minLength={12}/></label>
    <button className="btn" disabled={busy}>ذخیره و خروج از همه دستگاه‌ها</button></form>}
    {(tab===0||building&&tab===1)&&<>
    <div className="overviewRatios">
      {([['فعالیت اعضا',scoped.filter(active).length,scoped.length],['پذیرش دعوت',accepted.length,invites.length],['رسیدگی گذشته از مهلت',overdue.length,activeCases.length]] as const).map(([name,n,count],index)=>{
        const percent=count?Math.round(n*100/count):0;
        const k=[1,8,11][index];
        return <button key={name} className={index===2&&n?'ratio urgent':'ratio'} aria-expanded={queue===k} onClick={()=>reveal(k)}>
          <span className="shareDial"  style={{background:count?'conic-gradient('+(index===2?'#ffad85':'#64d6c6')+' '+percent+'%,#314263 0)':'#314263'}}><b>{count?fmt(percent)+'٪':'—'}</b></span>
          <span>{index===2&&n>0&&<SectionIcon kind={5}/>}{name}<small>{count?fmt(n)+' از '+fmt(count):'بدون داده'}</small></span><span aria-hidden="true">‹</span>
        </button>
      })}
    </div>
    <div className="summaryBand">{queues.slice(0,2).map((title,i)=>{
      const k=[6,10,11,8][i];
      return <button key={k} type="button" aria-expanded={queue===k} style={{textAlign:'right',background:queue===k?'#ffffff22':'transparent',color:'white',padding:10,borderRadius:14,cursor:'pointer'}} onClick={()=>reveal(k)}><SectionIcon kind={i?4:0}/>{title}<strong>{values[i]}</strong><small>{queue===k?'بستن جزئیات ↑':'نمایش جزئیات ‹'}</small></button>
    })}</div>
    {queue>=0&&records(queue)}
    {building&&tab===1&&<Activity building={building.id}/>}
    {building&&tab===1&&<BuildingDesk initial={target} key={building.id+target} b={building} d={d} refresh={refresh} now={now}/>}
    {['مدیریت و مالی','محصول و استفاده','بازاریابی و جذب','فنی'].map((name,g)=><details className="metricGroup deskFold" key={name}><summary><SectionIcon kind={g}/>{name}</summary>
    <small>{['موجودی دفتر، تعداد ساختمان‌ها و صف پرداخت‌ها','فعالیت حساب‌ها در سامانه و درخواست‌های ساختمان','ثبت‌نام و تبدیل دعوت به عضویت بر مبنای دعوت‌های ۳۰ روز گذشته','مدت خواندن اطلاعات در سرور'][g]}</small>
    <div className="tiles">{[[2,6,5],[1,4,7],[0,8,9],[3]][g].map(i=>{
    const [title,value,to]=[
    ['جذب • حساب جدید در ۳۰ روز',fmt(scoped.filter(u=>current(u.createdAt)).length),2],
      ['اعضای فعال در سامانه • ۳۰ روز',fmt(scoped.filter(active).length)+' از '+fmt(scoped.length),2],
      ['مانده بانک • ریال',fmt(total(id)),1],
      ['فنی • زمان خواندن داده',fmt(d.ms)+' ms',5],
      ['ورود موفق • ۳۰ روز',d.analytics?fmt(hits.length):'ثبت خاموش',3],
      ['ساختمان‌ها',fmt(buildings.length),1],
    ['پرداخت در انتظار',fmt(pending.length),1],
    ['درخواست تازه • ۳۰ روز',fmt(incoming.length),1],
    ['دعوت صادرشده',fmt(invites.length),2],
    ['دعوت پذیرفته‌شده',fmt(accepted.length),2]
    ][i];
    return <article className="card stat" key={i}><Info text={descriptions[i]}/><button disabled={i===4&&!d.analytics} aria-pressed={metric===i} onClick={()=>{show(-1);plot(metric===i?-1:i)}}>{title}<strong>{value}</strong></button>
    {i>=6?<button className="link" onClick={()=>{reveal(i)}}>مشاهده جزئیات ‹</button>:<button className="link" onClick={()=>{nav(Number(to),i===5?'':id);if(to===2)group(i===0?'new':'active')}}>مشاهده جزئیات ‹</button>}</article>
    })}</div>
    {[[2,6,5],[1,4,7],[0,8,9],[3]][g].includes(metric)&&<article className="card"><div className="tools">{metric!==3&&[7,14,30].map(n=><button key={n} aria-pressed={n===range} onClick={()=>period(n)}>{fmt(n)} روز</button>)}<button onClick={()=>plot(-1)}>بستن نمودار</button></div><Plot metric={metric} details={index=>records(metric,index)} key={metric+'-'+range+'-'+now} title={descriptions[metric]} values={history} days={metric===3?samples.map((_,i)=>'سنجش '+fmt(i+1)):dateLabels}/></article>}
    </details>)}</>}
    {tab===0&&<>
      <Fold title="مسیر فعالیت‌ها" kind={1}><Activity/></Fold>
      <Fold title="مدیریت خدمات" kind={3}><ServiceDesk/></Fold>
      <button className="directoryLink" onClick={()=>nav(1)}><SectionIcon kind={6}/>ساختمان‌ها · {fmt(buildings.length)}<span>‹</span></button>
    </>}
    {tab===1&&!building&&<><Heading title="ساختمان‌ها" help="برای دیدن نقش‌ها، وضعیت مالی و واحدها روی ساختمان بزنید. تعداد طبقات از طبقات دارای واحد در هر بلوک به دست می‌آید."/><select aria-label="عضویت" value={membership} onChange={e=>restrict(e.target.value)}><option value="">همه وضعیت‌های عضویت</option>{['trial','active','paused','expired','unknown'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select> <input placeholder="جست‌وجوی ساختمان" value={q} onChange={e=>search(e.target.value)}/>
    <div className="tiles buildingDirectory">{buildings.filter(b=>b.name.includes(q)&&(!membership||stateOf(d.plans.find(p=>p.buildingId===b.id),now)===membership)).map(b=><BuildingPortrait key={b.id} building={b} enter={()=>nav(1,b.id)}/>)}</div></>}

    {(tab===2||tab===4)&&<>
      {tab===4&&<><Heading title="میز ارتباطات" help="انتخاب گروه فقط فهرست را محدود می‌کند. گیرنده را پیش از ارسال بررسی کنید."/><div className="channels">{['',...Object.keys(clusters)].map(c=><button key={c} aria-pressed={channel===c} onClick={()=>{cluster(c);filter('');turn(0)}}>{c||'همه افراد'} <b>{fmt(scoped.filter(u=>!c||u.memberships.some(m=>(!id||m.buildingId===id)&&clusters[c].includes(m.role))).length)}</b></button>)}</div><p>صندوق داخلی • پوش {d.push?'آماده':'نیازمند کلید'} • پیامک کاوه‌نگار غیرفعال</p></>}
      <div className="tools"><input placeholder="نام یا تلفن" value={q} onChange={e=>{turn(0);search(e.target.value.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))))}}/>
      <select value={segment} onChange={e=>{turn(0);group(e.target.value)}}><option value="">همه حساب‌ها</option><option value="active">فعال</option><option value="idle">بدون فعالیت اخیر</option><option value="new">جذب ۳۰ روز</option><option value="first">ورود اول</option><option value="repeat">بازگشت</option></select>
      <select value={role} onChange={e=>{turn(0);cluster('');filter(e.target.value)}}><option value="">همه نقش‌ها</option>{Object.entries(roles).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>
      <select value={id} onChange={e=>{turn(0);pick(e.target.value)}}><option value="">همه ساختمان‌ها</option>{buildings.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      <p>{fmt(matches.length)} حساب • تازه‌ترین ثبت‌نام در ابتدا</p>
      <div className="tools"><button disabled={!page} onClick={()=>turn(page-1)}>قبلی</button>صفحه {fmt(page+1)}<button disabled={(page+1)*40>=matches.length} onClick={()=>turn(page+1)}>بعدی</button></div>
      {matches.slice(page*40,(page+1)*40).map(u=><details className="card person" key={u.id}><summary>{u.displayName||'بدون نام'} • <bdi>{u.contact}</bdi> • {active(u)?'فعال':'بدون فعالیت اخیر'}</summary>
      <p>عضویت {date(u.createdAt)} • آخرین مشاهده {date(u.lastSeenAt)}</p>
      <div className="tools"><a href={'tel:'+u.contact}>تماس</a><button onClick={()=>{
        const phone=window.prompt('شماره تماس دفترچه • شماره ورود تغییر نمی‌کند',u.contact)?.trim();
        if(phone && phone!==u.contact&&window.confirm(u.contact+' ← '+phone+' • شماره تماس تغییر کند؟'))void run(async()=>{await call('contact',{id:u.id,previous:u.contact,phone});await refresh();say('شماره تماس ثبت شد')})
      }}>ویرایش شماره تماس</button><button onClick={()=>edit(u)}>ویرایش نام حساب</button></div>
      {u.memberships.filter(m=>(!id||m.buildingId===id)&&(!channel||clusters[channel].includes(m.role))&&(!role||role===m.role)).map((m,i)=><div className="tools" key={i}>
        <button onClick={()=>nav(1,m.buildingId)}>{buildings.find(b=>b.id===m.buildingId)?.name} • {roles[m.role]} {m.unit?.number}</button>
        {tab===4&&buildings.filter(b=>b.id===m.buildingId).map(b=><Message key={b.id+u.id} u={u} b={b}/>)}</div>)}
      </details>)}</>}
    {tab===3&&<>
      <Atlas initial={id} buildings={buildings} sampleMap={d.sampleMap} open={key=>{nav(1,key);window.scrollTo(0,0)}} save={async x=>{
        const original=buildings.find(b=>b.id===x.id)!;
        await call('location',{id:x.id,city:x.city,latitude:x.latitude,longitude:x.longitude,previous:JSON.stringify([original.city,original.latitude,original.longitude])});await refresh()
      }}/>
      <p>ورودهای موفق ۳۰ روز اخیر • استان تقریبی شبکه، مستقل از محل ساختمان • ساعت تهران</p>
      {!d.analytics&&<p>ثبت ورود خاموش است.</p>}
      <div className="tiles"><article className="card"><Heading title="ایران • پراکندگی ورود" help="برآورد استان شبکه حساب در زمان ورود، مستقل از محل ساختمان است."/>
      <p>استان را برای دیدن رویدادهای ورود انتخاب کنید.</p>
      <select value={region} onChange={e=>locate(e.target.value)}><option value="">همه استان‌ها</option>{names.map((name,i)=>{const key=String(i).padStart(2,'0');return <option value={key} key={key}>{name} • {fmt(areas.get(key)||0)}</option>})}<option value="?">نامشخص • {fmt(areas.get('?')||0)}</option></select></article>
      <article className="card"><Heading title="تراکم ورود • شنبه تا جمعه" help="هر خانه یک ساعت از یک روز هفته است. برای دیدن ورودها روی آن بزنید."/><small>از راست ساعت ۰ تا ۲۳ • طلایی پررنگ‌تر یعنی ورود بیشتر</small>
      <div className="heat">{counts.map((n,i)=><button key={i} title={fmt(i%24)+' • '+fmt(n)+' ورود'} aria-label={fmt(i%24)+' • '+fmt(n)} style={{background:'rgba(241,185,73,'+(.08+.92*n/peak)+')'}} aria-pressed={hour===i} onClick={()=>when(i)}/>)}</div>
      <button onClick={()=>when(-1)}>{hour<0?'تمام ساعات':['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'][Math.floor(hour/24)]+' ساعت '+fmt(hour%24)+' ×'}</button></article></div>
      {hits.filter(e=>(hour<0||hour===localHour(e.createdAt))&&(!region||region===(e.region||'?'))).map((e,i)=>{const u=peopleById.get(e.userId);return <button className="person" key={i} onClick={()=>{nav(2,id);search(u?.phone||'')}}>{u?.displayName||'حساب'} • {e.region?names[Number(e.region)]||'نامشخص':'نامشخص'} • {date(e.createdAt)}</button>})}</>}
    {tab===0&&<Fold title="جذب و بازگشت • ۳۰ روز" kind={2}>
      {['حساب‌های جدید','حداقل یک ورود ثبت‌شده','ورود دوباره'].map((title,i)=>{
        const n=people.filter(u=>current(u.createdAt)&&(!i||events.filter(x=>x.userId===u.id).length>=i)).length;
        return <button className="person" key={title} onClick={()=>{nav(2);group(['new','first','repeat'][i])}}>{title} • {i&&!d.analytics?'ثبت خاموش':fmt(n)}<progress value={n} max={people.filter(u=>current(u.createdAt)).length||1}/></button>
      })}</Fold>}
    {tab===5&&<div className="tiles"><article className="card">خواندن داده از سرور<strong>{fmt(d.ms)} میلی‌ثانیه</strong></article><article className="card">دستگاه‌های ثبت‌شده<strong>{fmt(d.devices)}</strong>پوش {d.push?'پیکربندی شده':'پیکربندی نشده'}</article><article className="card">ثبت استان ورود<strong>{d.analytics?'فعال':'خاموش'}</strong>کاوه‌نگار خاموش</article></div>}
    </section></main>
}


type Inbox = {total:number;rows:{plan?:'price'|'hall'|'house'|null;verified:boolean;id:string;phone:string;name:string;area:string;units:number;createdAt:string}[]};
function MenuGroup({title,children}:{title:string;children:React.ReactNode}){
 const [open,toggle]=useState(true);
 return <div className="navGroup"><button className="groupLabel" aria-expanded={open} onClick={()=>toggle(!open)}>{title}<span aria-hidden="true">{open?'−':'+'}</span></button>
 <div hidden={!open}>{children}</div></div>;
}

function LeadInbox(){
  const [data,setData] = useState<Inbox>();
  const [error,setError] = useState(false);
  const [version,reload] = useState(0);
  useEffect(()=>{
    let live=true;
    call<Inbox>('leads').then(x=>{if(live){setData(x);setError(false)}}).catch(()=>{if(live)setError(true)});
    const timer=setTimeout(()=>reload(n=>n+1),60000);
    return ()=>{live=false;clearTimeout(timer)};
  },[version]);
  const [all,expand]=useState(false);
  return <article className="card siteInbox" tabIndex={-1} id="site-inbox">
    <div className="inboxHead"><h2><SectionIcon kind={4}/> درخواست‌های ثبت ساختمان از سایت</h2>
    <b role="status">{data?fmt(data.total)+' باز':error?'خطا':'در حال دریافت'}</b><button onClick={()=>reload(n=>n+1)}>به‌روزرسانی</button></div>
    {error&&<p role="alert">دریافت یا تغییر وضعیت انجام نشد.</p>}
    {data?.total===0&&!error&&<p>همهٔ درخواست‌ها پیگیری شده‌اند.</p>}
    {data?.rows.slice(0,all?50:3).map(r=><article key={r.id} style={{paddingBlock:16,borderBottom:'1px solid #8886'}}>
      <strong>{r.name} · {fmt(r.units)} واحد</strong> {r.area}
      <p>{new Date(r.createdAt).toLocaleString('fa-IR')} · {r.id.slice(0,8).toUpperCase()}</p>
      {r.plan && <p>طرح پیشنهادی کاربر · {({price:'پنجره',hall:'تالار',house:'عمارت'})[r.plan]}</p>}
      <span style={{color:r.verified?'#92eadc':'#ffda93'}}>{r.verified?'شماره تأییدشده':'نیازمند تأیید تلفنی'}</span>
      <a dir="ltr" href={'tel:'+r.phone}>{r.phone}</a>{' '}
      <button onClick={async()=>{
        if(!confirm('پیگیری این درخواست تمام شده است؟'))return;
        try{await call('leads/close',{id:r.id});reload(n=>n+1)}catch{setError(true)}
      }}>پایان پیگیری</button>
    </article>)}
    {data&&data.rows.length>3&&<button aria-expanded={all} onClick={()=>expand(!all)}>{all?'فقط سه درخواست اول':'مشاهده صف پیگیری'}</button>}
    {data&&data.total>50&&<p>۵۰ درخواست قدیمی‌تر نمایش داده شده‌اند. با پایان پیگیری، موارد بعدی ظاهر می‌شوند.</p>}
  </article>;
}

type Interest={id:string;createdAt:string;name:string;district:string;phone:string;count:number;party:string;sector:string;company:string;representative:string;nationalId:string;note:string;status:string};
function ServiceDesk(){
 const root='/platform/services';
 const {data,error,refresh}=useLoad<{leads:Interest[];tickets:Ticket[]}>(root,true);
 const [active,select]=useState<Ticket>(),[message,say]=useState(''),[view,open]=useState('');
 if(!data)return <article className="card">{error||'دریافت درخواست‌های سایت…'}<button onClick={refresh}>تلاش مجدد</button></article>;
 if(active)return <Thread root={root} admin ticket={active} done={()=>{select(undefined);refresh()}}/>;
 return <article className="card hub"><b>پیگیری تیم ارسی</b>
 <div className="grid2"><button className="btn" onClick={()=>{refresh();open(view==='leads'?'':'leads')}}>درخواست خدمات · {fmt(data.leads.filter(l=>l.status==='NEW').length)} جدید</button>
 <button className="btn sec" onClick={()=>{refresh();open(view==='tickets'?'':'tickets')}}>تیکت‌های پشتیبانی · {fmt(data.tickets.filter(t=>t.status==='OPEN').length)} باز</button></div>
 {message&&<p role="status">{message}</p>}
 {view==='leads'&&(data.leads.length?data.leads.map(l=><details key={l.id}><summary>{l.status==='NEW'?'جدید':l.status==='CONTACT'?'در حال پیگیری':'پایان‌یافته'} · {l.name} · {fmt(l.count)} واحد</summary>
 <p>{serviceDate(l.createdAt)} · {l.id.slice(-10).toUpperCase()}</p><p>{l.sector==='BUSINESS'?'تجاری و اداری':'مسکونی'} · {l.district} · {l.company||'شخص حقیقی'} {l.nationalId}</p>
 <p>{l.representative} <a href={'tel:'+l.phone}><bdi>{l.phone}</bdi></a></p>
 <form onSubmit={async e=>{e.preventDefault();try{await call('services/lead',{id:l.id,...Object.fromEntries(new FormData(e.currentTarget))});say('پیگیری ذخیره شد');refresh()}catch(x){say(msg(x))}}}>
 <label>وضعیت<select name="status" defaultValue={l.status}><option value="NEW">جدید</option><option value="CONTACT">در حال پیگیری</option><option value="DONE">پایان‌یافته</option></select></label>
 <label>مسئول و یادداشت پیگیری<textarea name="note" maxLength={600} defaultValue={l.note}/></label><button>ذخیره پیگیری</button></form></details>):<p>درخواستی ثبت نشده است.</p>)}
 {view==='tickets'&&(data.tickets.length?data.tickets.map(t=><button key={t.id} onClick={()=>select(t)}>{t.status==='OPEN'?'نیاز به پاسخ':'پاسخ داده شد'} · {t.building} · {t.subject}</button>):<p>تیکت بازی ندارید.</p>)}
 </article>
}

