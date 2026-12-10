import type { Metadata, Viewport } from 'next';
import { inter, nastaliq, ruqaa, vazirmatn } from '@/fonts';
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
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className={`${vazirmatn.variable} ${inter.variable} ${nastaliq.variable} ${ruqaa.variable}`}>
      <body>
        <div className="room">
          <div className="shell">{children}</div>
        </div>
        <SwRegister />
      </body>
    </html>
  );
}
