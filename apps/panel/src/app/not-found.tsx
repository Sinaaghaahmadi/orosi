import Link from 'next/link';
import { GlassWindow } from '@/components/Emblem';

export default function NotFound() {
  return (
    <main className="signin">
      <GlassWindow className="med dim" />
      <h1>این پنجره به جایی باز نمی‌شود.</h1>
      <p className="tag">صفحه‌ای که دنبالش بودید پیدا نشد.</p>
      <Link className="btn" href="/home">بازگشت به خانه</Link>
    </main>
  );
}
