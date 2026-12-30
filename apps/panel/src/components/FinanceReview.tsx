'use client';
import {useState} from 'react';
import {toman} from '@/lib/format';
import {api} from '@/lib/api';
type Report={trial:{fund:string;account:string;debit:string;credit:string}[];ages:string[];credit:string;commitments:{fund:string;category:string;status:string;amount:string}[]};
const rial=(v:bigint|string)=>toman(String(v))+' تومان';
const title=(k:string)=>({OPERATING:'جاری',RESERVE:'اندوخته',bank:'بانک',receivable:'دریافتنی',charges:'شارژ'} as Record<string,string>)[k]||k;
export function FinanceReview({building,platform=false}:{building:string;platform?:boolean}){
 const [report,set]=useState<Report|null>(null),[msg,say]=useState(''),[rate,tune]=useState(70),[cost,edit]=useState('0'),[fund,pick]=useState('');
 async function read(){say('در حال محاسبه…');try{
 const r=platform?await api<Report>('/platform/finance',{json:{id:building},headers:{'x-orosi-platform':'1'}}):await api<Report>('/buildings/'+building+'/dues/finance');set(r);say('')
 }catch{say('دریافت گزارش ممکن نشد. دسترسی و اتصال را بررسی کنید.')}}
 const rows=report?.trial.filter(x=>!fund||fund===x.fund)||[];
 const sum=(field:'debit'|'credit')=>rows.reduce((s,x)=>s+BigInt(x[field]),0n);
 const bank=report?.trial.filter(x=>x.account==='bank').reduce((n,x)=>n+BigInt(x.debit)-BigInt(x.credit),0n)??0n;
 const debt=report?.ages.reduce((n,x)=>n+BigInt(x),0n)??0n;
 const known=report?.commitments.filter(x=>x.status==='APPROVED').reduce((n,x)=>n+BigInt(x.amount),0n)??0n;
 return <article className="card" style={{display:'grid',gap:12}}>
 <button className="btn sec" onClick={read}>{report?'به‌روزرسانی گزارش':'تراز آزمایشی، مطالبات و سناریوی نقدینگی'}</button>
 <output>{msg}</output>{report&&<>
 <details open><summary>مانده واحدها بر اساس قدیمی‌ترین سررسید</summary>
 <p className="lbl">کل بدهی هر واحد در یک گروه قرار می‌گیرد. این گروه‌بندی سن تک‌تک اقساط را نشان نمی‌دهد.</p>
 {report.ages.map((v,i)=><div className="row" key={i}><span>{['تا سررسید','۱ تا ۳۰ روز','۳۱ تا ۹۰ روز','بیش از ۹۰ روز','بدون سررسید'][i]}</span><b>{rial(v)}</b></div>)}
 <p>جمع بدهی {rial(debt)} • اعتبار واحدها {rial(report.credit)}</p></details>
 <details><summary>تراز آزمایشی از ابتدای دفتر</summary>
 <label className="field">صندوق<select value={fund} onChange={e=>pick(e.target.value)}><option value="">همه</option>{Array.from(new Set(report.trial.map(x=>x.fund))).map(x=><option key={x} value={x}>{title(x)}</option>)}</select></label>
 {rows.map(x=><div key={x.fund+x.account} className="row"><span>{title(x.fund)} • {title(x.account)}</span><span>بدهکار {rial(x.debit)}<br/>بستانکار {rial(x.credit)}</span></div>)}
 <strong>اختلاف دو ستون {rial(sum('debit')-sum('credit'))}</strong></details>
 <details><summary>درخواست هزینه و تعهدات باز</summary>{report.commitments.map(x=><p key={x.fund+x.category+x.status}>{title(x.fund)} • {x.category} • {x.status==='APPROVED'?'مصوب':'منتظر بررسی'} • {rial(x.amount)}</p>)}{!report.commitments.length&&'موردی ثبت نشده است.'}</details>
 <details><summary>سناریوی نقدینگی • ۳۰ روز آینده</summary><p>موجودی امروز {rial(bank)} • تعهدات مصوب {rial(known)}</p>
 <label className="field">درصد وصول فرضی {rate.toLocaleString('fa-IR')}٪<input type="range" min="0" max="100" value={rate} onChange={e=>tune(Number(e.target.value))}/></label>
 <label className="field">سایر هزینه‌های پیش‌بینی‌شده به تومان<input dir="ltr" inputMode="numeric" value={cost} onChange={e=>{const s=e.target.value.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));if(/^\d{0,24}$/.test(s))edit(s)}}/></label>
 <strong>مانده فرضی {rial(bank+debt*BigInt(rate)/100n-known-10n*BigInt(cost||'0'))}</strong>
 <p className="lbl">با فرض پرداخت همه تعهدات مصوب و وصول درصد انتخابی از بدهی امروز. زمان وصول و هزینه‌های پیش‌بینی‌نشده قطعی نیستند. هیچ سندی ثبت نمی‌شود.</p></details>
 </>}</article>
}
