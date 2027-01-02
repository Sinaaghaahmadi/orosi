'use client';
import { useEffect, useState } from 'react';
import type { SiteCopy } from '@/copy';
import { Link } from '@/i18n/navigation';
import { Mark } from '../Bits';

const ITEMS = [
  'charge:tower',
  'ledger:ledger',
  'seals:seals',
  'year:year',
  'roles:roles',
  'plaque:plaque',
  'pricing:pricing',
  'tale:tale',
].map((s) => s.split(':') as [keyof SiteCopy['nav'], string]);

export function Nav({ c, locale }: { c: SiteCopy['nav']; locale: string }) {
  const [on, setOn] = useState('');
  useEffect(() => {
    let ticking = false;
    const read = () => {
      ticking = false;
      let cur = '';
      for (const [, id] of ITEMS)
        if (
          (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <
          innerHeight * 0.5
        )
          cur = id;
      setOn(cur);
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(read);
      }
    };
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header className="nav">
      <a className="brand" href="#window" aria-label={c.home}>
        <Mark />
        <b>اُرُسی</b>
      </a>
      <nav className="links" aria-label={c.sections}>
        {ITEMS.map(([k, id]) => (
          <a key={id} href={`#${id}`} className={on === id ? 'on' : undefined}>
            {c[k]}
          </a>
        ))}
      </nav>
      <div className="tools">
        <Link href={`/?classic=1#${on || "window"}`} locale={locale === 'fa' ? 'en' : 'fa'} lang={locale === 'fa' ? 'en' : 'fa'}>
          {c.other}
        </Link>
        {/* the panel is a separate app (another zone) at /app: a full page load, not client navigation */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="signin" href="/app/">
          {c.signin}
        </a>
      </div>
      <a className="btn gold" href="#invite">
        {c.invite}
      </a>
    </header>
  );
}
