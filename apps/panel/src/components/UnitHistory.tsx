'use client';
import {useState} from 'react';
import {Amount,Card,Eyebrow} from '@/components/ui';
import {api} from '@/lib/api';
import {faDigits,jalaliDate} from '@/lib/format';
export type HistoryData= {
 ledger?:{unitId:string;debitRial:string;creditRial:string;entry:{seq:number;createdAt:string;kind:string}}[];
 bills?:{id:string;unitId:string;status:string;dueDate:string;amountRial:string;period:{year:number;month:number}}[];
};
export function UnitHistory({data,id,building,preview=false}:{data:HistoryData;id:string;building:string;preview?:boolean}){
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
 {bills.map(b=><a className="row" key={b.id} href={preview?undefined:'/app/statements/'+b.id}><span>{faDigits(b.period.year+' / '+b.period.month)} • {({PAID:'پرداخت شده',PARTIAL:'ناقص',DUE:'پرداخت نشده',OVERDUE:'معوق'} as Record<string,string>)[b.status]}<br/>سررسید {jalaliDate(b.dueDate)}</span><Amount rial={b.amountRial}/></a>)}
 {!bills.length&&<p>صورت‌حساب منتشرشده‌ای وجود ندارد.</p>}</Card>
 <Card><Eyebrow brand="دفتر">ریز گردش واحد</Eyebrow>
 <div className="filters">{[['all','همه'],['debit','افزایش بدهی'],['credit','کاهش بدهی']].map(([k,t])=><button key={k} aria-pressed={filter===k} onClick={()=>pick(k)}>{t}</button>)}</div>
 {visible.slice(0,limit).map((x,i)=><div className="row" key={i}><span>سند {faDigits(x.entry.seq)} • {jalaliDate(x.entry.createdAt)}<br/>{BigInt(x.debitRial)>0n?'بدهکار':'بستانکار'}</span><Amount rial={BigInt(x.debitRial)>0n?x.debitRial:x.creditRial}/></div>)}
 {!visible.length&&<p>گردشی در این دسته نیست.</p>}{visible.length>limit&&<button className="link" onClick={()=>more(limit+12)}>نمایش بیشتر</button>}</Card>
 {bills.length>0&&<Card><details><summary>اعتراض به صورت‌حساب</summary>
 <p className="lbl">این درخواست در بخش رسیدگی واحد ثبت می‌شود. اطلاعات کارت یا رمز را وارد نکنید.</p>
 <form className="form" onSubmit={async e=>{
 e.preventDefault();if(preview)return;const f=new FormData(e.currentTarget);const bill=bills.find(x=>x.id===f.get('bill'));if(!bill||busy)return;
 wait(true);show('');
 try{const r=await api<{request:{number:number;dueAt:string|null}}>('/buildings/'+building+'/requests',{json:{kind:'OTHER',category:'other',scope:'UNIT',unitId:id,title:'اعتراض مالی • '+bill.period.year+'/'+bill.period.month,body:'شناسه صورت‌حساب '+bill.id+'\n'+String(f.get('body')).trim()}});
 show('شماره پیگیری '+faDigits(r.request.number)+(r.request.dueAt?' • مهلت رسیدگی '+jalaliDate(r.request.dueAt):''))}
 catch(e){show(e instanceof Error?e.message:'ثبت انجام نشد')}finally{wait(false)}
 }}>
 <label className="field">دوره<select name="bill">{bills.map(b=><option key={b.id} value={b.id}>{faDigits(b.period.year+'/'+b.period.month)}</option>)}</select></label>
 <label className="field">توضیح<textarea name="body" required minLength={5} maxLength={1500}/></label>
 <button className="btn" disabled={preview||busy||result.startsWith('شماره')}>ثبت اعتراض</button>
 <output>{result}</output>{preview?<p>در پیش‌نمایش، ثبت اعتراض غیرفعال است.</p>:<a href={['','app','requests'].join('/')}>پیگیری درخواست‌ها</a>}</form></details></Card>}</>
}

