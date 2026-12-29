'use client';
import {useState} from 'react';
import {Card} from '@/components/ui';
import {tomanToRial} from '@/lib/input';
import {previewBalance,prorateRial} from '@/lib/financePreview';

const rial=(n:bigint)=>n.toLocaleString('fa-IR')+' ریال';

export function PaymentEffect({owed,value}:{owed:bigint;value:string}){
 const {credit,debt}=previewBalance(owed,value);
 return <output className="banner">پس از تأیید حسابدار، در صورت ثابت ماندن سایر تراکنش‌ها، {credit>0n?'اعتبار '+rial(credit):debt>0n?'بدهی '+rial(debt):'حساب تسویه می‌شود'}</output>;
}

export function ShareCalculator(){
 const [price,setPrice]=useState('');
 const [days,setDays]=useState(30);
 const [previous,setPrevious]=useState(15);
 const amount=tomanToRial(price);
 const shares=amount?prorateRial(BigInt(amount),days,previous):null;
 return <Card><details><summary>تقسیم شارژ هنگام تعویض مستأجر</summary>
 <div className="form"><label className="field">شارژ مشمول تقسیم (تومان)<input inputMode="numeric" value={price} onChange={e=>setPrice(e.target.value)}/></label>
 <label className="field">طول دوره<select value={days} onChange={e=>{const n=Number(e.target.value);setDays(n);setPrevious(Math.min(previous,n))}}>{[29,30,31].map(n=><option key={n} value={n}>{n.toLocaleString('fa-IR')} روز</option>)}</select></label>
 <label>روزهای قرارداد قبلی · {previous.toLocaleString('fa-IR')}<input type="range" min={0} max={days} value={previous} onChange={e=>setPrevious(Number(e.target.value))}/></label>
 {shares?<output>قبلی {rial(shares[0])}<br/>جدید {rial(shares[1])}</output>:price?'مبلغ صحیح و مثبت وارد کنید.':null}
 <small>صرفاً محاسبه روزشمار است. مانده دفتر تغییر نمی‌کند.</small></div></details></Card>;
}

const services=[
 ['بیمه خانه','ازکی','https://www.azki.com/'],
 ['اسباب‌کشی','نوبار','https://nobaar.com/'],
 ['اسباب‌کشی','آچاره','https://achareh.co/categories/moving-and-carrying/'],
 ['اسباب‌کشی تهران','خدمت از ما','https://khedmatazma.com/order/moving/tehran']
];
export function LocalServices(){
 const [provider,choose]=useState(0);
 const [draft,setDraft]=useState('');
 const [category,pick]=useState('داروخانه');
 const [copied,mark]=useState('');
 const [kind,name,url]=services[provider];
 return <Card><details><summary>اطراف ساختمان و خدمات خانه</summary>
 <div className="form">
 <label className="field">جست‌وجو در محله<select value={category} onChange={e=>{pick(e.target.value);mark('')}}>{['داروخانه','سوپرمارکت','نانوایی','خشکشویی','کلیدسازی'].map(x=><option key={x}>{x}</option>)}</select></label>
 <button type="button" className="btn sec" onClick={async()=>{try{await navigator.clipboard.writeText(category);mark('عبارت کپی شد. در نشان، محله ساختمان را انتخاب و عبارت را جست‌وجو کنید.')}catch{mark('عبارت را دستی در نشان جست‌وجو کنید.')}}}>کپی «{category}»</button>
 <output>{copied}</output><a className="btn sec" target="_blank" rel="noopener noreferrer" href="https://neshan.org/maps">باز کردن نقشه نشان</a>
 <label className="field">خدمت و ارائه‌دهنده<select value={provider} onChange={e=>{choose(Number(e.target.value));setDraft('')}}>{services.map(([k,n],i)=><option key={n} value={i}>{k} · {n}</option>)}</select></label>
 <form key={provider} className="form" onChange={()=>setDraft('')} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);setDraft([kind,name,f.get('scope'),f.get('size')+' متر مربع'].join(' · '))}}>
 <label className="field">{provider?'نوع جابه‌جایی':'پوشش موردنظر'}<select name="scope">{(provider?['حمل با بسته‌بندی','فقط حمل']:['آتش‌سوزی','زلزله']).map(x=><option key={x}>{x}</option>)}</select></label>
 <label className="field">متراژ واحد<input name="size" required type="number" step="1" min="1" max="10000"/></label>
 <button className="btn sec">تهیه پیش‌نویس</button></form>
 {draft&&<><output>{draft}</output><small>پیش‌نویس موقت است. اطلاعاتی ارسال نمی‌شود. قیمت و ثبت نهایی در سایت ارائه‌دهنده انجام می‌شود.</small>
 <a className="btn" target="_blank" rel="noopener noreferrer" href={url}>ادامه در {name}</a></>}
 </div></details></Card>;
}
