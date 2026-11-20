import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Footer } from '@/components/Footer';
import { Nav } from '@/components/Nav';
import { ScrollFx } from '@/components/ScrollFx';
import { inter, vazirmatn } from '@/fonts';
import { routing } from '@/i18n/routing';
import '../globals.css';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  // On Vercel, fall back to the project's production domain (system env) when NEXT_PUBLIC_SITE_URL is unset.
  const site =
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');
  return {
    metadataBase: new URL(site),
    title: { default: t('title'), template: `${t('title')} · %s` },
    description: t('desc'),
    alternates: { languages: { fa: '/', en: '/en' } },
    openGraph: { title: t('title'), description: t('desc'), locale: locale === 'fa' ? 'fa_IR' : 'en_GB', type: 'website' },
    icons: { icon: '/brand/favicon.svg' },
  };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const dir = locale === 'fa' ? 'rtl' : 'ltr';
  return (
    <html lang={locale} dir={dir} className={`${vazirmatn.variable} ${inter.variable}`} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider>
          <div className="page" id="page" dir={dir} lang={locale}>
            <div className="grain" aria-hidden="true" />
            <Nav />
            <div className="rail" aria-hidden="true"><i id="railFill" /></div>
            {children}
            <Footer />
            <ScrollFx />
          </div>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
