import localFont from 'next/font/local';

/** Vazirmatn (OFL) for Persian UI, Inter (OFL) for Latin. Self-hosted: no third-party request at page load. */
export const vazirmatn = localFont({
  src: [
    { path: './fonts/vazirmatn-arabic-wght-normal.woff2', style: 'normal' },
    { path: './fonts/vazirmatn-latin-wght-normal.woff2', style: 'normal' },
    { path: './fonts/vazirmatn-latin-ext-wght-normal.woff2', style: 'normal' },
  ],
  variable: '--font-vazirmatn',
  weight: '100 900',
  display: 'swap',
  fallback: ['Tahoma', 'system-ui', 'sans-serif'],
  adjustFontFallback: false,
});

export const inter = localFont({
  src: [{ path: './fonts/inter-latin-wght-normal.woff2', style: 'normal' }],
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});
