'use client';
import { GlassWindow } from '@/components/Emblem';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="signin">
      <GlassWindow className="med dim" />
      <h1>لحظه‌ای نور رفت.</h1>
      <p className="tag">این صفحه درست باز نشد. یک بار دیگر امتحان کنید.</p>
      <button className="btn" type="button" onClick={reset}>تلاش دوباره</button>
    </main>
  );
}
