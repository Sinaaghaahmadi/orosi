import { useLocale, useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { Divider, Promises, Wall } from '@/components/Bits';
import { BuildingsStrip } from '@/components/BuildingsStrip';
import { Hero } from '@/components/Hero';
import { Knots } from '@/components/Knots';
import { Medallion } from '@/components/Medallion';
import { Rituals } from '@/components/Rituals';
import { ScreenFirstView } from '@/components/Screens';
import { TalkForm } from '@/components/TalkForm';
import { Link } from '@/i18n/navigation';

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return <Home />;
}

function Home() {
  const t = useTranslations();
  const locale = useLocale();
  const num = (i: number) => (locale === 'en' ? String(i) : '۱۲۳'[i - 1]);
  return (
    <>
      <style>{`body{background:var(--room)} body::before{background:var(--room)} .world{border-block-start:1px solid var(--plaster-400)}`}</style>
      <Hero />
      <main className="world">
        {/* part one */}
        <section className="sec" id="what">
          <div className="wrap two wide start">
            <div>
              <p className="eyebrow r">{t('what.eb')}</p>
              <h2 className="r" style={{ marginBlockStart: 14 }}>{t('what.h')}</h2>
              <div className="lines" style={{ marginBlockStart: 28 }}>
                <p className="bigline r">{t('what.1')}</p><p className="bigline r">{t('what.2')}</p><p className="bigline r">{t('what.3')}</p><p className="bigline r">{t('what.4')}</p>
              </div>
            </div>
            <div><Knots label={t('what.knotsAria')} /><p className="cap r">{t('what.cap')}</p></div>
          </div>
        </section>

        <Divider />

        {/* part two */}
        <section className="sec" id="why">
          <div className="wrap">
            <div className="head"><p className="eyebrow r">{t('why.eb')}</p><h2 className="r">{t('why.h')}</h2><p className="lead r">{t('why.lead')}</p></div>
            <Promises />
          </div>
        </section>

        {/* month teaser */}
        <section className="sec sunk">
          <div className="wrap teaser">
            <div className="txt">
              <p className="eyebrow r">{t('mt.eb')}</p>
              <h2 className="r">{t('mt.h')}</h2>
              <p className="r">{t('mt.p')}</p>
              <Link className="link r" href="/month">{t('cta.see')}</Link>
            </div>
            <div className="r" style={{ display: 'grid', justifyItems: 'center' }}>
              <div className="phone small" role="img" aria-label={t('mo.phoneAria')}>
                <div className="glass"><div className="screen on"><ScreenFirstView /></div></div>
              </div>
            </div>
          </div>
        </section>

        {/* name teaser */}
        <section className="sec nameteaser">
          <Wall />
          <div className="wrap teaser">
            <div className="r"><Medallion className="bigmed" /></div>
            <div className="txt">
              <p className="eyebrow r">{t('nt.eb')}</p>
              <h2 className="r">{t('nt.h')}</h2>
              <p className="r">{t('nt.p')}</p>
              <Link className="link r" href="/name">{t('cta.name')}</Link>
            </div>
          </div>
        </section>

        <Rituals />

        <Divider dim />

        {/* buildings teaser */}
        <section className="sec" id="buildings">
          <div className="wrap">
            <div className="head"><p className="eyebrow r">{t('bt.eb')}</p><h2 className="r">{t('bt.h')}</h2><p className="lead r">{t('bt.p')}</p></div>
          </div>
          <BuildingsStrip limit={8} />
          <div className="wrap"><Link className="link r" href="/buildings">{t('cta.allb')}</Link></div>
        </section>

        {/* owners abroad */}
        <section className="sec sunk away" id="away">
          <div className="wrap two">
            <div>
              <div className="head"><h2 className="r">{t('aw.h')}</h2><p className="lead r">{t('aw.lead')}</p></div>
              <ul>
                <li className="r"><b>{t('aw.1h')}</b><span>{t('aw.1')}</span></li>
                <li className="r"><b>{t('aw.2h')}</b><span>{t('aw.2')}</span></li>
                <li className="r"><b>{t('aw.3h')}</b><span>{t('aw.3')}</span></li>
              </ul>
            </div>
            <OtherLanguageBox />
          </div>
        </section>

        {/* talk */}
        <section className="sec talk" id="talk">
          <div className="wrap two start">
            <div className="side">
              <h2 className="r">{t('tk.h')}</h2>
              <p className="r">{t('tk.lead')}</p>
              <div className="steps r">
                {([1, 2, 3] as const).map((i) => (
                  <div key={i}><span>{num(i)}</span><div><b>{t(`tk.s${i}h`)}</b><p>{t(`tk.s${i}`)}</p></div></div>
                ))}
              </div>
            </div>
            <TalkForm />
          </div>
        </section>
      </main>
    </>
  );
}

/** The away-owner box shows the *other* language's brand line, so each reader sees the other side of the window. */
function OtherLanguageBox() {
  const t = useTranslations('aw');
  const en = t('boxH').startsWith('Every');
  return (
    <div className="enbox r" id="enbox" lang={en ? 'en' : 'fa'}>
      <p className="big">{t('boxH')}</p>
      <p className="sub">{t('boxP')}</p>
    </div>
  );
}
