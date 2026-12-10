'use client';
import { useEffect } from 'react';
import { runScenes, seg } from '../scenes';

/** Drives the story's scroll scenes: pictures settle in, the knot assembles, colour drains, a day passes. */
export function StoryFx() {
  useEffect(() => {
    const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
    const id = (s: string) => document.getElementById(s)!;
    const pieces = all('#c6 .pc'),
      hours = all('#hours li');
    const grey = id('grayWin'),
      sun = id('sun'),
      dark = id('dark'),
      patches = id('patches'),
      glow = id('glow'),
      sky = id('p8');
    return runScenes(
      (el, p) => {
        el.style.setProperty('--p', p.toFixed(3));
        if (el.id === 'c6')
          pieces.forEach((pc, k) => {
            const q = seg(p, 0.2 + k * 0.05, 0.45 + k * 0.05),
              away = (1 - q).toFixed(3);
            pc.style.transform = `translate(calc(var(--dx)*${away}),calc(var(--dy)*${away}))`;
            pc.style.opacity = String(0.2 + q * 0.8);
          });
        if (el.id === 'c9') grey.setAttribute('opacity', seg(p, 0.4, 0.95).toFixed(3));
        if (el.id === 'day') {
          const a = Math.PI * (1 - seg(p, 0.1, 0.75)),
            night = seg(p, 0.8, 0.95),
            dawn = 1 - seg(p, 0, 0.2),
            dim = night > 0.5 || p < 0.15;
          sun.setAttribute('cx', (300 + 170 * Math.cos(a)).toFixed(1));
          sun.setAttribute('cy', (300 - 230 * Math.sin(a)).toFixed(1));
          dark.setAttribute('opacity', (Math.max(dawn, night) * 0.6).toFixed(3));
          patches.setAttribute(
            'transform',
            `translate(${(-120 + 240 * seg(p, 0.15, 0.75)).toFixed(1)} 0)`,
          );
          patches.setAttribute('opacity', (seg(p, 0.12, 0.25) * (1 - night)).toFixed(3));
          glow.setAttribute('opacity', night.toFixed(3));
          sky.style.setProperty('--sky1', dim ? '#0a0c1f' : '#3d6fc4');
          sky.style.setProperty('--sky2', dim ? '#26306a' : '#bfe0f5');
          const k = p < 0.15 ? 0 : p < 0.38 ? 1 : p < 0.6 ? 2 : p < 0.8 ? 3 : 4;
          hours.forEach((h, i) => h.classList.toggle('now', i === k));
        }
      },
      (el, r, vh) =>
        el.id === 'day' ? -r.top / Math.max(1, r.height - vh) : (vh - r.top) / (vh * 0.8),
    );
  }, []);
  return <div className="bar" id="bar" aria-hidden="true" />;
}
