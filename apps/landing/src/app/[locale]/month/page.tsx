import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { CtaBand, Divider } from '@/components/Bits';
import { Month } from '@/components/Month';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'nav' });
  return { title: t('month') };
}

export default function MonthPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return <Body />;
}

function Body() {
  const t = useTranslations('mo');
  return (
    <main className="world">
      <section className="phero">
        <div className="wrap">
          <p className="eyebrow r">{t('eb')}</p>
          <h1 className="r" style={{ marginBlockStart: 16 }}>{t('h')}</h1>
          <p className="lead r">{t('lead')}</p>
        </div>
      </section>
      <Divider />
      <section className="sec month" id="month">
        <div className="wrap">
          <Month />
          <p className="note r" style={{ marginBlockStart: 36, fontSize: '.875rem', color: 'var(--text2)', maxWidth: '70ch' }}>{t('note')}</p>
        </div>
      </section>
      <CtaBand />
    </main>
  );
}
