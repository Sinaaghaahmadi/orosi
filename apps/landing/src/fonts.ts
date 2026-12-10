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

/** Noto Nastaliq Urdu (OFL): Persian headlines. `lang="fa"` on <html> selects the Persian letter and digit forms. */
export const nastaliq = localFont({
  src: [{ path: './fonts/noto-nastaliq-urdu-arabic-700-normal.woff2', style: 'normal' }],
  variable: '--font-nastaliq',
  weight: '700',
  display: 'swap',
  adjustFontFallback: false,
});

/** Aref Ruqaa (OFL): the اُرُسی wordmark only. */
export const ruqaa = localFont({
  src: [{ path: './fonts/aref-ruqaa-arabic-700-normal.woff2', style: 'normal' }],
  variable: '--font-ruqaa',
  weight: '700',
  display: 'swap',
  adjustFontFallback: false,
});

/** Amiri (OFL), Latin only: English headlines, where Nastaliq has no letters. */
export const amiri = localFont({
  src: [{ path: './fonts/amiri-latin-700-normal.woff2', style: 'normal' }],
  variable: '--font-amiri',
  weight: '700',
  display: 'swap',
  adjustFontFallback: false,
});
