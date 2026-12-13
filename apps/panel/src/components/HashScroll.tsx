'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * A deep link such as /parking#alert-… lands on a page whose content arrives after the first paint, so the
 * browser's own jump finds nothing. This waits for the element (up to 4 s), scrolls to it and flashes it.
 */
export function HashScroll() {
  const path = usePathname();
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    let tries = 0;
    const t = setInterval(() => {
      const el = document.getElementById(id);
      if (el) {
        clearInterval(t);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 2000);
      } else if (++tries > 40) clearInterval(t);
    }, 100);
    return () => clearInterval(t);
  }, [path]);
  return null;
}
