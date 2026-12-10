'use client';
import { TopBar } from '@/components/Shell';
import { Card } from '@/components/ui';
import { useSession } from '@/lib/session';

/** SY-09 Help & your Ostadkar. Help lives in the same place on every screen (WCAG 3.2.6). */
export default function HelpPage() {
  const { signOut } = useSession();
  return (
    <>
      <TopBar title="راهنما" back="/home" />
      <main className="screen">
        <Card>
          <div className="ostadkar"><div className="mono" aria-hidden="true">ک</div><div className="nm"><b>کاوه نمونه</b><small>استادکار شما · مدیر حساب ساختمان</small></div></div>
          <span className="lbl">شنبه تا چهارشنبه، ۹ تا ۱۷ · پاسخ به هر سؤال تا یک روز کاری</span>
        </Card>
        <Card>
          <b className="cardh">چطور صورت‌حساب را بخوانم؟</b>
          <p className="lbl">هر قلم یک مبنای تقسیم دارد (متراژ، مساوی، مصوبه) و یک یا چند سند. مهر «بسته‌شده توسط حسابدار» یعنی دوره قفل شده و اعداد دیگر تغییر نمی‌کنند.</p>
        </Card>
        <Card>
          <b className="cardh">چرا نمی‌توانم هزینه‌ی خودم را تأیید کنم؟</b>
          <p className="lbl">ثبت‌کننده هرگز تأییدکننده نیست. هزینه‌های بزرگ چند امضا می‌خواهند؛ هیچ گره‌ای تنها نیست.</p>
        </Card>
        <Card>
          <b className="cardh">مالک دور هستم. چطور وارد شوم؟</b>
          <p className="lbl">ورود با کد پیامکی است. passkey، اپ احراز هویت و کد ایمیلی در نسخه‌ی بعد اضافه می‌شوند.</p>
        </Card>
        <button type="button" className="btn sec" onClick={() => void signOut()}>خروج از حساب</button>
      </main>
    </>
  );
}
