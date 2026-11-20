import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { MedallionInk } from './Medallion';

export function Divider({ dim = false }: { dim?: boolean }) {
  return <div className={`divider ${dim ? 'dim' : ''}`} aria-hidden="true" />;
}

export function Wall({ caption }: { caption?: string }) {
  return <div className="wall r">{caption ? <span className="cap">{caption}</span> : null}</div>;
}

/** The brass plaque as a styled block (used on the buildings page). */
export function Plate() {
  const t = useTranslations('rit');
  return (
    <div className="plate r" role="img" aria-label={t('plateAria')}>
      <MedallionInk className="mini" />
      <span className="line">{t('plate')}</span>
      <span className="en" lang="en">Orosi</span>
    </div>
  );
}

export function CtaBand() {
  const t = useTranslations();
  return (
    <section className="sec sunk tight">
      <div className="wrap cta-band"><h2 className="r">{t('tk.h')}</h2><Link className="btn r" href="/#talk">{t('cta.talk')}</Link></div>
    </section>
  );
}

export function Promises() {
  const t = useTranslations('pr');
  const Diamond = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="8" height="8" fill="currentColor" transform="rotate(45 12 12)" /></svg>;
  return (
    <div className="prom-grid">
      {([1, 2, 3, 4, 5, 6] as const).map((i) => <div key={i} className="r"><Diamond /><b>{t(String(i))}</b></div>)}
    </div>
  );
}
