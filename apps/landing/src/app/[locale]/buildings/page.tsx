import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { Divider, Plate } from '@/components/Bits';
import { BuildingsStrip } from '@/components/BuildingsStrip';
import { MedallionMini } from '@/components/Medallion';
import { Skyline } from '@/components/Skyline';
import { Link } from '@/i18n/navigation';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'nav' });
  return { title: t('buildings') };
}

export default function BuildingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return <Body />;
}

function Body() {
  const t = useTranslations();
  return (
    <main className="world">
      <section className="phero">
        <div className="wrap">
          <p className="eyebrow r">{t('bd.eb')}</p>
          <h1 className="r" style={{ marginBlockStart: 16 }}>{t('bd.h')}</h1>
          <p className="lead r">{t('bd.lead')}</p>
        </div>
      </section>

      <section className="sec tight" style={{ paddingBlockStart: 16 }}>
        <div className="wrap">
          <Skyline />
          <p className="overline r" style={{ marginBlockStart: 10, color: 'var(--text3)' }}>{t('bd.skyCap')}</p>
        </div>
      </section>

      <Divider />

      <section className="sec sunk" id="list">
        <BuildingsStrip withFilters />
      </section>

      <section className="sec" id="founders">
        <div className="wrap">
          <div className="head"><p className="eyebrow r">{t('bd.fdEb')}</p><h2 className="r">{t('bd.fdH')}</h2><p className="lead r">{t('bd.fdP')}</p></div>
          <div className="founders r">
            {Array.from({ length: 10 }, (_, i) => <div key={i}><MedallionMini className="" /><span>{t('bd.slot')}</span></div>)}
          </div>
        </div>
      </section>

      <Divider dim />

      <section className="sec" id="badge">
        <div className="wrap badge">
          <Plate />
          <div className="txt"><h2 className="r">{t('bd.badgeH')}</h2><p className="r">{t('bd.badgeP')}</p><Link className="btn r" href="/#talk" style={{ width: 'max-content' }}>{t('cta.talk')}</Link></div>
        </div>
      </section>
    </main>
  );
}
