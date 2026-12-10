'use client';
import { useEffect } from 'react';
import { digits } from '@/digits';
import { runScenes, seg, type Scene } from '../scenes';

const CLOSED_MONTHS = 9;
const UNITS = 24;

/** Drives the main page's scroll scenes. The markup is server-rendered; this only moves it. */
export function SiteFx({ locale }: { locale: string }) {
  useEffect(() => {
    const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
    const id = (s: string) => document.getElementById(s)!;
    const num = digits(locale);
    const sash = id('sash'),
      story = all('#story li'),
      lights = all('#tower [data-r]'),
      rows = all('#rows tr'),
      flag = all('#rows .flag')[0];
    const slots = all('#slots .slot'),
      months = all('#months .mo'),
      arcs = all('#globe .arc');
    const on = (el: Element, c: string, v: boolean) => el.classList.toggle(c, v);

    const scenes: Record<string, Scene> = {
      window(el, p) {
        el.style.setProperty('--p', String(p));
        sash.setAttribute('transform', `translate(0 ${-300 * seg(p, 0.08, 0.8)})`);
        el.style.setProperty('--l', String(seg(p, 0.25, 0.85)));
        const k = p < 0.3 ? 0 : p < 0.6 ? 1 : 2;
        story.forEach((li, i) => on(li, 'now', i === k));
      },
      tower(el, p) {
        const s = seg(p, 0.05, 0.85),
          n = Math.round(s * UNITS * 0.96);
        lights.forEach((w) => on(w, 'on', Number(w.dataset.r) < n));
        id('pct').textContent = num(Math.round(s * 96)) + (locale === 'fa' ? '٪' : '%');
        el.style.setProperty('--p', String(s));
      },
      ledger(_, p) {
        const s = seg(p, 0.05, 0.8);
        rows.forEach((tr, i) => on(tr, 'ink', s >= (i + 0.5) / rows.length));
        on(flag, 'marked', s >= 0.97);
      },
      seals(_, p) {
        const s = seg(p, 0.1, 0.85);
        slots.forEach((sl, i) => on(sl, 'down', s >= (i + 1) / 4));
        on(id('paid'), 'on', s >= 0.97);
      },
      year(_, p) {
        const s = seg(p, 0.15, 0.7);
        months.forEach((m, i) =>
          m.toggleAttribute('data-lit', i < CLOSED_MONTHS && s >= (i + 0.5) / CLOSED_MONTHS),
        );
      },
      roles(el, p) {
        el.style.setProperty('--p', String(seg(p, 0, 0.55)));
      },
      abroad(_, p) {
        const s = seg(p, 0.15, 0.75);
        arcs.forEach((a, i) => {
          a.style.strokeDashoffset = String(1 - seg(s, i * 0.1, i * 0.1 + 0.5));
        });
      },
      plaque(_, p) {
        id('brass').style.setProperty('--p', String(seg(p, 0.2, 0.8)));
      },
    };
    const stop = runScenes(
      (el, p) => scenes[el.id]?.(el, p),
      (el, r, vh) =>
        el.classList.contains('tall')
          ? -r.top / Math.max(1, r.height - vh)
          : (vh - r.top) / (vh + r.height * 0.5),
    );
    const hero = id('heroStick');
    const glow = (e: PointerEvent) => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty('--mx', `${e.clientX - r.left}px`);
      hero.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    hero.addEventListener('pointermove', glow);
    return () => {
      stop();
      hero.removeEventListener('pointermove', glow);
    };
  }, [locale]);
  return <div className="bar" id="bar" aria-hidden="true" />;
}
