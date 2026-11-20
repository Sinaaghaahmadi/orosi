import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { MedallionInk } from './Medallion';

export function Footer() {
  const t = useTranslations();
  return (
    <footer className="foot">
      <div className="wrap inner">
        <div>
          <Link className="brand" href="/">
            <MedallionInk className="mini" />
            <span className="fa">اُرُسی</span>
            <span className="en" style={{ fontSize: '.6875rem' }}>Orosi</span>
          </Link>
          <p className="motto">{t('ft.motto')}</p>
          <div className="fine"><span>{t('ft.place')}</span><span>{t('ft.draft')}</span></div>
        </div>
        <nav aria-label={t('nav.links')}>
          <Link href="/name">{t('nav.name')}</Link>
          <Link href="/month">{t('nav.month')}</Link>
          <Link href="/buildings">{t('nav.buildings')}</Link>
          <Link href="/#talk">{t('cta.talk')}</Link>
        </nav>
      </div>
    </footer>
  );
}
