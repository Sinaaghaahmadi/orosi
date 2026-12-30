'use client';
import {TopBar} from '@/components/Shell';
import {useSession} from '@/lib/session';
export default function HelpPage(){
 const {signOut,unit}=useSession();
 return <><TopBar title="راهنما" back="/home"/><main className="screen">
 {unit&&<details className="card hub"><summary>چطور شارژ را پرداخت کنم؟</summary><p>در خانه، «پرداخت شارژ و ثبت واریز» را باز کنید. شمارهٔ واحد و مبلغ را بررسی کنید. در شبیه‌ساز بانکی هیچ پولی جابه‌جا نمی‌شود.</p></details>}
 <details className="card hub"><summary>چطور مشخصاتم را تغییر دهم؟</summary><p>در پروفایل، درخواست تغییر را باز کنید و سمت فعلی را انتخاب کنید. مدیر همان ساختمان درخواست را بررسی می‌کند. برای شمارهٔ جدید، تأیید کد هم لازم است.</p></details>
 <details className="card hub"><summary>چطور نوشته‌ها را بزرگ کنم؟</summary><p>در پروفایل، یکی از چهار اندازهٔ نوشته را انتخاب کنید. انتخاب شما روی همین مرورگر می‌ماند.</p></details>
 <details className="card hub"><summary>چطور از نتیجه باخبر شوم؟</summary><p>زنگ بالای صفحه را بزنید. برای دریافت اعلان روی دستگاه، از پروفایل وارد تنظیمات اعلان‌ها شوید.</p></details>
 <details className="card hub"><summary>چطور صورت‌حساب را بخوانم؟</summary><p>هر هزینه بر اساس متراژ، سهم مساوی یا مصوبه تقسیم می‌شود. حسابدار پس از بررسی دوره را می‌بندد.</p></details>
 <button type="button" className="btn sec" onClick={()=>void signOut()}>خروج از حساب</button></main></>
}