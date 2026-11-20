'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { MedallionMini } from './Medallion';

const ITEMS: { href: string; key: 'what' | 'name' | 'month' | 'buildings' }[] = [
  { href: '/#what', key: 'what' },
  { href: '/name', key: 'name' },
  { href: '/month', key: 'month' },
  { href: '/buildings', key: 'buildings' },
];

export function Nav() {
  const t = useTranslations('nav');
  const tc = useTranslations('cta');
  const locale = useLocale();
  const pathname = usePathname();
  const onRoom = pathname === '/';
  const [lit, setLit] = useState(!onRoom);

  useEffect(() => {
    const hero = document.querySelector<HTMLElement>('.hero');
    const onScroll = () => {
      const y = window.scrollY;
      setLit(hero ? y > hero.offsetHeight - 64 : y > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);

  return (
    <header className={`nav ${onRoom ? 'on-room' : ''} ${lit ? 'lit' : ''}`.trim()} id="nav">
      <div className="inner">
        <Link className="brand" href="/" aria-label={t('home')}>
          <MedallionMini />
          <span className="fa">اُرُسی</span>
        </Link>
        <nav aria-label={t('sections')}>
          {ITEMS.map((it) => (
            <Link key={it.key} href={it.href} aria-current={pathname === it.href ? 'page' : undefined}>
              {t(it.key)}
            </Link>
          ))}
        </nav>
        <div className="lang" role="group" aria-label={t('lang')}>
          <Link href={pathname} locale="fa" aria-current={locale === 'fa' ? 'true' : undefined} lang="fa"><span>فا</span></Link>
          <Link href={pathname} locale="en" aria-current={locale === 'en' ? 'true' : undefined} lang="en"><span>EN</span></Link>
        </div>
        {/* the panel is a separate app (another zone) at /app: a full page load, not client navigation */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="signin" href="/app/">{t('signin')}</a>
        <Link className="btn sm" href="/#talk">{tc('talk')}</Link>
      </div>
    </header>
  );
}
