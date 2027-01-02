import { GlassWindow } from '@/components/Emblem';

export const metadata = { title: 'اتصال قطع است' };

export default function Offline() {
  return (
    <main className="signin" style={{ alignContent: 'center', paddingBlock: 32 }}>
      <GlassWindow className="med" />
      <h1>اتصال برقرار نیست</h1>
      <p className="tag" style={{ maxWidth: '30ch', margin: 0 }}>
        برای نمایش ماندهٔ به‌روز به اینترنت نیاز دارید. پس از اتصال، دوباره تلاش کنید.
      </p>
      {/* A native same-document URL works without hydration and keeps the requested query. */}
      <a href="" className="btn" style={{ maxWidth: 280 }}>تلاش دوباره</a>
    </main>
  );
}
