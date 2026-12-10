import { GlassWindow } from '@/components/Emblem';

export default function Offline() {
  return (
    <main className="signin">
      <GlassWindow className="med dim" />
      <h1>اتصال برقرار نیست.</h1>
      <p className="tag">ارسی اعداد را هرگز از حافظه نشان نمی‌دهد. وقتی اتصال برگشت، صفحه را دوباره باز کنید.</p>
    </main>
  );
}
