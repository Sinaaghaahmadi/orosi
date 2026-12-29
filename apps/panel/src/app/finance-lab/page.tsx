import {notFound} from 'next/navigation';
import {LocalServices,ShareCalculator} from '@/components/ResidentPreview';
import {lab} from './sample';
export default function Lab(){
 if(process.env.VERCEL_ENV!=='preview' || process.env.NEXT_PUBLIC_FINANCE_V2!=='true') notFound();
 return <main dir="rtl" style={{maxWidth:1600,margin:'auto',padding:12}}>
 <div style={{maxWidth:640,margin:'auto'}}>
 <h1 style={{fontSize:'1.2rem'}}>ارسی · محیط آزمایشی</h1>
 <p>اطلاعات ساختگی است. با بارگذاری دوباره پاک می‌شود.</p>
 <LocalServices/><ShareCalculator/></div>
 <iframe title="آزمایش مالی ارسی" sandbox="allow-scripts" srcDoc={lab} style={{width:'100%',height:'85dvh',border:0,marginTop:12}}/>
 </main>;
}
