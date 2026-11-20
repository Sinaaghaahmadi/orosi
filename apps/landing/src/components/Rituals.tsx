import { useTranslations } from 'next-intl';

function MedallionSeal({ x, y, r = 15, pane = 'var(--text)' }: { x: number; y: number; r?: number; pane?: string }) {
  const s = r / 15;
  return (
    <g transform={`translate(${x} ${y})`} fill="none" stroke="currentColor">
      <circle r={r} strokeWidth={1.6} />
      <g strokeWidth={0.9}><line x1={-5 * s} y1={-14 * s} x2={-5 * s} y2={14 * s} /><line x1={5 * s} y1={-14 * s} x2={5 * s} y2={14 * s} /><line x1={-14 * s} y1={-5 * s} x2={14 * s} y2={-5 * s} /><line x1={-14 * s} y1={5 * s} x2={14 * s} y2={5 * s} /></g>
      <rect x={-5 * s} y={-5 * s} width={10 * s} height={10 * s} fill={pane} stroke="none" />
    </g>
  );
}

/** Three rituals, each with its own captioned object. The yearbook was dropped from Orosi's commitments. */
export function Rituals() {
  const t = useTranslations();
  return (
    <section className="sec" id="rituals">
      <div className="wrap">
        <div className="head"><h2 className="r">{t('rit.h')}</h2><p className="lead r">{t('rit.lead')}</p></div>
        <div className="rituals">

          <div className="rit r">
            <div className="w">{t('rit.1w')}</div>
            <div className="tx"><h3>{t('rit.1h')}</h3><p>{t('rit.1')}</p></div>
            <figure className="fig">
              <svg className="fsvg" viewBox="0 0 300 220" role="img" aria-label={t('rit.f1a')}>
                <defs><pattern id="ob-lat" width="14" height="14" patternUnits="userSpaceOnUse"><polygon points="7,0 14,7 7,14 0,7" fill="none" stroke="currentColor" strokeWidth=".7" /></pattern></defs>
                <rect x="30" y="20" width="240" height="190" rx="2" fill="var(--sunken)" stroke="var(--border)" />
                <rect x="30" y="20" width="80" height="12" rx="2" fill="var(--sunken)" stroke="var(--border)" />
                <rect x="46" y="34" width="208" height="176" fill="var(--raised)" stroke="var(--border-strong)" />
                <rect x="46" y="34" width="208" height="16" fill="url(#ob-lat)" style={{ color: 'var(--text3)' }} />
                <text x="150" y="72" textAnchor="middle" className="ft t">{t('ob.title')}</text>
                <text x="150" y="88" textAnchor="middle" className="ft s">{t('ob.date')}</text>
                <g stroke="var(--border)" strokeWidth="1"><line x1="62" y1="124" x2="166" y2="124" /><line x1="62" y1="152" x2="166" y2="152" /><line x1="62" y1="180" x2="166" y2="180" /></g>
                <g fill="none" stroke="var(--text)" strokeWidth="1.3" strokeLinecap="round">
                  <path d="M70 121 c5 -11 9 4 15 -3 s9 6 16 -6 s12 9 20 -1 s9 -8 18 -2 s8 4 14 1" />
                  <path d="M72 149 c7 -9 11 2 18 -5 s10 7 17 -3 s11 6 19 -5 s10 5 16 0" />
                  <path d="M68 177 c6 -8 12 3 20 -4 s12 6 19 -2 s9 -7 17 -1 s10 6 18 0" />
                </g>
                <g className="ft s" style={{ fontSize: '8.5px' }}>
                  <text x="240" y="127" textAnchor="end">{t('ob.s1')}</text>
                  <text x="240" y="155" textAnchor="end">{t('ob.s2')}</text>
                  <text x="240" y="183" textAnchor="end">{t('ob.s3')}</text>
                </g>
                <MedallionSeal x={222} y={86} />
              </svg>
              <figcaption className="fc">{t('rit.1c')}</figcaption>
            </figure>
          </div>

          <div className="rit r">
            <div className="w">{t('rit.2w')}</div>
            <div className="tx"><h3>{t('rit.2h')}</h3><p>{t('rit.2')}</p></div>
            <figure className="fig">
              <svg className="fsvg" viewBox="0 0 300 220" role="img" aria-label={t('rit.f2a')}>
                <defs><clipPath id="nt-clip"><rect x="0" y="0" width="300" height="220" /></clipPath></defs>
                <g clipPath="url(#nt-clip)">
                  <rect x="58" y="10" width="184" height="260" rx="30" fill="var(--ink-900)" />
                  <rect x="66" y="18" width="168" height="244" rx="24" fill="var(--ink-950)" />
                  <rect x="118" y="18" width="64" height="12" fill="var(--ink-900)" />
                  <text x="150" y="80" textAnchor="middle" className="ft" style={{ fill: 'var(--ink-50)', fontSize: 34, fontWeight: 300 }}>{t('nt.time')}</text>
                  <text x="150" y="98" textAnchor="middle" className="ft" style={{ fill: 'var(--ink-300)', fontSize: 9 }}>{t('nt.date')}</text>
                  <rect x="78" y="118" width="144" height="80" rx="12" fill="var(--ink-900)" stroke="var(--ink-800)" />
                  <g transform="translate(205 136)" fill="none" stroke="var(--ink-50)"><circle r="8" strokeWidth="1.4" /><rect x="-2.6" y="-2.6" width="5.2" height="5.2" fill="var(--amber-300)" stroke="none" /></g>
                  <text x="192" y="139" textAnchor="end" className="ft" style={{ fill: 'var(--ink-300)', fontSize: 8 }}>{t('nt.app')}</text>
                  <text x="210" y="160" textAnchor="end" className="ft" style={{ fill: 'var(--ink-50)', fontSize: 11, fontWeight: 600 }}>{t('fx.lightAzar')}</text>
                  <text x="210" y="178" textAnchor="end" className="ft" style={{ fill: 'var(--ink-300)', fontSize: 8.5 }}>{t('nt.sub')}</text>
                </g>
              </svg>
              <figcaption className="fc">{t('rit.2c')}</figcaption>
            </figure>
          </div>

          <div className="rit r">
            <div className="w">{t('rit.3w')}</div>
            <div className="tx"><h3>{t('rit.3h')}</h3><p>{t('rit.3')}</p></div>
            <figure className="fig">
              <svg className="fsvg" viewBox="0 0 300 220" role="img" aria-label={t('rit.f3a')}>
                <defs>
                  <linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: 'var(--amber-100)' }} /><stop offset=".45" style={{ stopColor: 'var(--amber-300)' }} /><stop offset="1" style={{ stopColor: 'var(--amber-500)' }} /></linearGradient>
                  <pattern id="stone" width="60" height="24" patternUnits="userSpaceOnUse"><path d="M0 24 H60 M30 0 V24" fill="none" stroke="var(--plaster-400)" strokeWidth=".6" /></pattern>
                </defs>
                <rect x="0" y="0" width="300" height="220" fill="var(--sunken)" />
                <rect x="0" y="0" width="300" height="220" fill="url(#stone)" opacity=".8" />
                <rect x="226" y="0" width="74" height="220" fill="var(--ink-800)" />
                <rect x="226" y="0" width="10" height="220" fill="var(--plaster-400)" />
                <rect x="248" y="18" width="40" height="184" fill="none" stroke="var(--ink-700)" strokeWidth="1.5" />
                <circle cx="258" cy="112" r="3.5" fill="var(--amber-500)" />
                <rect x="52" y="64" width="150" height="104" rx="2" fill="var(--ink-900)" opacity=".18" transform="translate(4 6)" />
                <rect x="52" y="64" width="150" height="104" rx="2" fill="url(#brass)" stroke="var(--amber-700)" strokeWidth="1" />
                <rect x="59" y="71" width="136" height="90" fill="none" stroke="var(--amber-700)" strokeWidth=".7" opacity=".7" />
                <g fill="var(--amber-100)" stroke="var(--amber-700)" strokeWidth=".7"><circle cx="60" cy="72" r="3" /><circle cx="194" cy="72" r="3" /><circle cx="60" cy="160" r="3" /><circle cx="194" cy="160" r="3" /></g>
                <g stroke="var(--amber-700)" strokeWidth=".8"><line x1="58" y1="70" x2="62" y2="74" /><line x1="192" y1="70" x2="196" y2="74" /><line x1="58" y1="158" x2="62" y2="162" /><line x1="192" y1="158" x2="196" y2="162" /></g>
                <g transform="translate(127 100)" fill="none" stroke="var(--ink-900)"><circle r="17" strokeWidth="1.6" /><g strokeWidth=".9"><line x1="-5.5" y1="-16" x2="-5.5" y2="16" /><line x1="5.5" y1="-16" x2="5.5" y2="16" /><line x1="-16" y1="-5.5" x2="16" y2="-5.5" /><line x1="-16" y1="5.5" x2="16" y2="5.5" /></g><rect x="-5.5" y="-5.5" width="11" height="11" fill="var(--amber-100)" stroke="var(--ink-900)" strokeWidth=".8" /></g>
                <text x="127" y="140" textAnchor="middle" className="ft" style={{ fill: 'var(--ink-900)', fontSize: 9.5, fontWeight: 500 }}>{t('rit.plate')}</text>
                <text x="127" y="153" textAnchor="middle" style={{ fill: 'var(--ink-800)', fontFamily: 'var(--font-latin)', fontSize: 5.5, letterSpacing: '.25em' }}>OROSI</text>
              </svg>
              <figcaption className="fc">{t('rit.3c')}</figcaption>
            </figure>
          </div>

        </div>
      </div>
    </section>
  );
}
