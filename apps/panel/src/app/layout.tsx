import type { Metadata, Viewport } from 'next';
import { vazir } from '@/fonts';
import { SwRegister } from '@/components/Shell';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'اُرُسی', template: 'اُرُسی · %s' },
  description: 'حساب ساختمان، روشن برای همه‌ی ساکنان.',
  manifest: '/app/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'اُرُسی', statusBarStyle: 'black-translucent' },
  icons: { icon: '/app/favicon.svg', apple: '/app/icons/icon-192.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#080a1a',
  colorScheme: 'dark light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html suppressHydrationWarning lang="fa" dir="rtl" className={vazir.variable}>
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{__html:"try{const n=localStorage.getItem('orosi-size');if(['100','112','125','140'].includes(n))document.documentElement.style.fontSize=n+'%';if(localStorage.getItem('orosi-theme')==='day')document.body.dataset.theme='day'}catch{}"}} />
        <div className="room">
          <div className="shell">{children}</div>
        </div>
        <SwRegister />
      </body>
    </html>
  );
}
