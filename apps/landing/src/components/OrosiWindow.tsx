'use client';
import { useEffect, useRef } from 'react';

/** The full orosi window: three sashes, coloured transom, courtyard with pool and cypresses. The middle sash rises as you scroll. */
export function OrosiWindow({ label }: { label: string }) {
  const sashRef = useRef<SVGGElement>(null);
  useEffect(() => {
    const sash = sashRef.current!;
    const section = sash.closest('section')!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const vh = window.innerHeight, r = section.getBoundingClientRect();
        const sp = reduce ? 0.6 : Math.max(0, Math.min(1, (0.9 * vh - r.top) / (0.9 * vh + r.height * 0.35)));
        sash.setAttribute('transform', `translate(0 ${(-sp * 210).toFixed(1)})`);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <svg className="window r" viewBox="0 0 420 790" role="img" aria-label={label}>
      <defs>
        <pattern id="gt" width="42" height="42" patternUnits="userSpaceOnUse"><polygon points="21,0 42,21 21,42 0,21" fill="none" stroke="currentColor" strokeWidth="1" /><rect x="6" y="6" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1" /></pattern>
        <clipPath id="transom"><path d="M20 262 V130 Q20 92 72 66 L210 28 L348 66 Q400 92 400 130 V262 Z" /></clipPath>
        <clipPath id="midbay"><rect x="146" y="262" width="128" height="438" /></clipPath>
      </defs>
      <g opacity=".28"><polygon className="amber" points="150,712 300,712 340,780 110,780" /><polygon className="lajvard" points="60,720 130,720 100,780 20,780" /><polygon className="lajvard" points="300,720 370,720 410,780 330,780" /></g>
      <g clipPath="url(#midbay)">
        <rect className="yard" x="146" y="262" width="128" height="438" />
        <line x1="146" y1="596" x2="274" y2="596" stroke="currentColor" strokeWidth="1" opacity=".45" />
        <path className="sarv" d="M168 596 C160 560 164 520 172 486 C180 520 184 560 176 596 Z" />
        <path className="sarv" d="M250 596 C242 566 246 530 254 500 C262 530 266 566 258 596 Z" />
        <rect className="pool" x="176" y="618" width="68" height="40" /><line className="pool" x1="186" y1="632" x2="234" y2="632" opacity=".6" /><line className="pool" x1="186" y1="644" x2="234" y2="644" opacity=".4" />
      </g>
      <g className="lattice"><rect x="20" y="262" width="126" height="438" fill="url(#gt)" /><rect x="274" y="262" width="126" height="438" fill="url(#gt)" /></g>
      <rect className="frame" x="20" y="262" width="126" height="438" /><rect className="frame" x="274" y="262" width="126" height="438" />
      <g clipPath="url(#midbay)">
        <g ref={sashRef}>
          <rect className="sash-fill" x="146" y="262" width="128" height="438" />
          <rect className="lattice" x="146" y="262" width="128" height="438" fill="url(#gt)" />
          <rect className="frame" x="146" y="262" width="128" height="438" />
        </g>
      </g>
      <g clipPath="url(#transom)">
        <rect className="lattice" x="20" y="28" width="380" height="234" fill="url(#gt)" />
        <polygon className="amber" points="210,54 240,84 210,114 180,84" />
        <polygon className="lajvard" points="126,146 152,172 126,198 100,172" /><polygon className="lajvard" points="294,146 320,172 294,198 268,172" />
        <polygon className="lajvard" points="210,182 232,204 210,226 188,204" />
        <polygon className="amber" points="62,214 80,232 62,250 44,232" /><polygon className="amber" points="358,214 376,232 358,250 340,232" />
      </g>
      <path className="frame" d="M20 262 V130 Q20 92 72 66 L210 28 L348 66 Q400 92 400 130 V262" />
      <g className="lattice"><line x1="20" y1="262" x2="400" y2="262" /><line x1="146" y1="262" x2="146" y2="80" /><line x1="274" y1="262" x2="274" y2="80" /><line x1="20" y1="200" x2="400" y2="200" /><line x1="20" y1="140" x2="400" y2="140" /></g>
      <line className="sill" x1="8" y1="700" x2="412" y2="700" />
      <line className="sill" x1="8" y1="708" x2="412" y2="708" opacity=".5" />
    </svg>
  );
}
