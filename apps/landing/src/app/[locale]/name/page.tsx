import type { Metadata } from 'next';
import { useLocale, useTranslations } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { CtaBand, Divider, Wall } from '@/components/Bits';
import { Medallion, MedallionMini } from '@/components/Medallion';
import { OrosiWindow } from '@/components/OrosiWindow';
import { SignatureBox } from '@/components/SignatureBox';
import { faDigits } from '@/data/towers';


export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'nav' });
  return { title: t('name') };
}

export default function NamePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return <Body />;
}

function MarkFull({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="-21 -21 42 42" aria-hidden="true">
      <circle r="19" fill="none" stroke="currentColor" strokeWidth="2" />
      <g stroke="currentColor" strokeWidth="1.5" fill="none"><line x1="-6" y1="-17" x2="-6" y2="17" /><line x1="6" y1="-17" x2="6" y2="17" /><line x1="-17" y1="-6" x2="17" y2="-6" /><line x1="-17" y1="6" x2="17" y2="6" /></g>
      <rect className="pn" x="-6" y="-6" width="12" height="12" />
      <g fill="currentColor"><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 6) rotate(45)" /></g>
    </svg>
  );
}

function Body() {
  const t = useTranslations('nm');
  const locale = useLocale();
  const num = (i: number) => (locale === 'en' ? String(i) : faDigits(i));
  return (
    <main className="world">
      <section className="phero">
        <div className="wrap">
          <p className="eyebrow r">{t('eb')}</p>
          <h1 className="r" style={{ marginBlockStart: 16 }}><span className="fa-name">اُرُسی</span></h1>
          <p className="lead r">{t('sub')}</p>
        </div>
      </section>
      <Wall caption={t('wallCap')} />

      <section className="sec story" id="window">
        <div className="wrap two wide">
          <div>
            <div className="lines">
              <p className="bigline r">{t('s1')}</p><p className="bigline r">{t('s2')}</p><p className="bigline r">{t('s3')}</p><p className="bigline r">{t('s4')}</p>
              <p className="r name">{t('name')}</p>
            </div>
          </div>
          <div><OrosiWindow label={t('winAria')} /></div>
        </div>
      </section>

      <Divider />

      <section className="sec" id="name">
        <div className="wrap two narrow start">
          <div><h2 className="r">{t('nameH')}</h2></div>
          <div className="lines"><p className="bigline r">{t('name1')}</p><p className="bigline r" style={{ fontWeight: 600 }}>{t('name2')}</p></div>
        </div>
      </section>

      <section className="sec sunk" id="lessons">
        <div className="wrap">
          <div className="head"><h2 className="r">{t('lesH')}</h2><p className="lead r">{t('lesL')}</p></div>
          <div className="lessons">
            {([1, 2, 3, 4, 5] as const).map((i) => (
              <div key={i} className="les r"><b>{t(`l${i}a`)}</b><p>{t(`l${i}b`)}</p><p className="in">{t(`l${i}c`)}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" id="mark">
        <div className="wrap">
          <div className="head"><h2 className="r">{t('markH')}</h2><p className="lead r">{t('markL')}</p></div>
          <div className="marks">
            <div className="r"><svg viewBox="-21 -21 42 42" aria-hidden="true"><circle r="19" fill="none" stroke="currentColor" strokeWidth="2" /></svg><h3>{t('m1h')}</h3><p>{t('m1')}</p></div>
            <div className="r"><svg viewBox="-21 -21 42 42" aria-hidden="true"><g stroke="currentColor" strokeWidth="1.5" fill="none"><line x1="-6" y1="-18" x2="-6" y2="18" /><line x1="6" y1="-18" x2="6" y2="18" /><line x1="-18" y1="-6" x2="18" y2="-6" /><line x1="-18" y1="6" x2="18" y2="6" /></g><g fill="currentColor"><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 6) rotate(45)" /></g></svg><h3>{t('m2h')}</h3><p>{t('m2')}</p></div>
            <div className="r"><svg viewBox="-21 -21 42 42" aria-hidden="true"><rect className="m-pane" x="-6" y="-6" width="12" height="12" /></svg><h3>{t('m3h')}</h3><p>{t('m3')}</p></div>
          </div>
        </div>
      </section>

      <section className="sec sunk" id="geometry">
        <div className="wrap two narrow start">
          <div><h2 className="r">{t('geoH')}</h2><p className="lead r" style={{ marginBlockStart: 16 }}>{t('geoL')}</p></div>
          <svg className="geo r" viewBox="-34 -34 68 68" role="img" aria-label={t('geoAria')}>
            <defs><clipPath id="gclip"><circle r="18" /></clipPath></defs>
            <circle className="thin" r="20" /><circle className="thin dash" r="18" />
            <g clipPath="url(#gclip)"><rect className="pane" x="-6" y="-6" width="12" height="12" /><g className="thin"><line x1="-6" y1="-18" x2="-6" y2="18" /><line x1="6" y1="-18" x2="6" y2="18" /><line x1="-18" y1="-6" x2="18" y2="-6" /><line x1="-18" y1="6" x2="18" y2="6" /></g>
              <g fill="currentColor"><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 6) rotate(45)" /></g></g>
            <g className="dim dash"><line x1="-30" y1="0" x2="30" y2="0" /><line x1="0" y1="-30" x2="0" y2="30" /></g>
            <g className="dim"><line x1="-20" y1="25" x2="20" y2="25" /><line x1="-20" y1="23.5" x2="-20" y2="26.5" /><line x1="20" y1="23.5" x2="20" y2="26.5" /><line x1="-20" y1="20.5" x2="-20" y2="24" /><line x1="20" y1="20.5" x2="20" y2="24" /></g>
            <text x="0" y="29" textAnchor="middle">Ø 40u</text>
            <g className="dim"><line x1="-18" y1="-25" x2="18" y2="-25" /><line x1="-18" y1="-26.5" x2="-18" y2="-23.5" /><line x1="18" y1="-26.5" x2="18" y2="-23.5" /></g>
            <text x="0" y="-27" textAnchor="middle">Ø 36u · 3 × 12u</text>
            <g className="dim"><line x1="-6" y1="-21.5" x2="6" y2="-21.5" /><line x1="-6" y1="-22.5" x2="-6" y2="-20.5" /><line x1="6" y1="-22.5" x2="6" y2="-20.5" /></g>
            <text x="0" y="-19.6" textAnchor="middle" style={{ fontSize: '2px' }}>12u</text>
            <g className="dim"><line x1="19" y1="-14" x2="27" y2="-19" /><line x1="12" y1="-6" x2="27" y2="-9.5" /><line x1="6" y1="6" x2="27" y2="12" /></g>
            <text x="28" y="-18.3" style={{ fontSize: '2.2px' }}>2u</text>
            <text x="28" y="-8.8" style={{ fontSize: '2.2px' }}>1.5u</text>
            <text x="28" y="12.7" style={{ fontSize: '2.2px' }}>3u</text>
          </svg>
        </div>
      </section>

      <section className="sec" id="versions">
        <div className="wrap">
          <div className="head"><h2 className="r">{t('verH')}</h2><p className="lead r">{t('verL')}</p></div>
          <div className="versions r">
            <div className="v1"><MarkFull className="" /><span className="lbl">{t('v1')}</span></div>
            <div className="v2"><MarkFull className="" /><span className="lbl">{t('v2')}</span></div>
            <div className="v3"><MarkFull className="" /><span className="lbl">{t('v3')}</span></div>
            <div className="v4"><MarkFull className="" /><span className="lbl">{t('v4')}</span></div>
            <div className="v5"><svg viewBox="-21 -21 42 42" aria-hidden="true"><circle r="18.5" fill="none" stroke="currentColor" strokeWidth="3" /><rect className="pn" x="-6" y="-6" width="12" height="12" /></svg><span className="lbl">{t('v5')}</span></div>
          </div>
          <div className="lockups r">
            <div className="lu-fa" dir="rtl"><Medallion className="" /><span className="fa">اُرُسی</span></div>
            <div className="lu-en" dir="ltr"><Medallion className="" /><span className="en">Orosi</span></div>
          </div>
        </div>
      </section>

      <section className="sec sunk" id="motion">
        <div className="wrap">
          <div className="head"><h2 className="r">{t('motH')}</h2><p className="lead r">{t('motL')}</p></div>
          <div className="motion">
            <SignatureBox replay={t('replay')} />
            <div className="motsteps r">
              {([1, 2, 3, 4] as const).map((i) => <div key={i}><span>{num(i)}</span><b>{t(`mo${i}`)}</b></div>)}
            </div>
          </div>
        </div>
      </section>

      <section className="sec" id="palette">
        <div className="wrap">
          <div className="head"><h2 className="r">{t('palH')}</h2><p className="lead r">{t('palL')}</p></div>
          <div className="pal r">
            <div className="c1"><b>{t('c1')}</b><small>plaster · #F7F3EC</small></div>
            <div className="c2"><b>{t('c2')}</b><small>ink · #1B1A17</small></div>
            <div className="c3"><b>{t('c3')}</b><small>lajvard · #23408E</small></div>
            <div className="c4"><b>{t('c4')}</b><small>amber · #B7791F</small></div>
          </div>
          <div className="typebox r">
            <p className="sample"><b>اُرُسی</b> ۱۴۰۵ · <span className="en" style={{ fontWeight: 300, textTransform: 'none', letterSpacing: '-.01em' }}>Orosi 2026</span></p>
            <p style={{ color: 'var(--text2)' }}>{t('type')}</p>
          </div>
          <div className="quotes r"><p>{t('q1')}</p><p>{t('q2')}</p><p>{t('q3')}</p></div>
        </div>
      </section>

      <CtaBand />
      <span hidden><MedallionMini /></span>
    </main>
  );
}
