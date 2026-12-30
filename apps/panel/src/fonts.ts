import localFont from 'next/font/local';

export const vazir = localFont({
  src: [
    { path: './fonts/Vazir-Regular.woff2', weight: '400' },
    { path: './fonts/Vazir-Bold.woff2', weight: '700' },
  ],
  display: 'swap',
  variable: '--font-vazir',
});
