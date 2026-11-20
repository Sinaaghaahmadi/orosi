'use client';
import { useEffect } from 'react';
import { usePathname } from '@/i18n/navigation';

/** Shared scroll choreography: reveal-on-scroll (.r) and the side rail. Re-armed on every route change. */
export function ScrollFx() {
  const pathname = usePathname();
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rail = document.getElementById('railFill');
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const total = document.documentElement.scrollHeight - window.innerHeight;
        if (rail) rail.style.height = (total > 0 ? (window.scrollY / total) * 100 : 0) + '%';
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    let io: IntersectionObserver | undefined;
    if ('IntersectionObserver' in window && !reduce) {
      const els = Array.from(document.querySelectorAll<HTMLElement>('.r'));
      const vh = window.innerHeight;
      els.forEach((el) => {
        if (el.getBoundingClientRect().top > vh * 0.92) el.classList.add('pre');
      });
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.remove('pre');
              io?.unobserve(e.target);
            }
          });
        },
        { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
      );
      els.forEach((el) => io!.observe(el));
    }
    return () => {
      window.removeEventListener('scroll', onScroll);
      io?.disconnect();
    };
  }, [pathname]);
  return null;
}
