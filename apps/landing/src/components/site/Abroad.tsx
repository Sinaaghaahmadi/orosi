'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CITIES, ctrl, TEHRAN, type Pt } from '@/art/geo';
import type { SiteCopy } from '@/copy';
import { Art, Kicker } from '../Bits';

type Icon = 'pay' | 'vote' | 'doc' | 'key' | 'seal';
const ICONS: Record<Icon, string> = {
  pay: '<path d="M4 7h16v11H4ZM4 11h16M8 15h3"/>',
  vote: '<path d="M5 12l4 4 10-10"/>',
  doc: '<path d="M7 3h7l4 4v14H7ZM14 3v4h4M10 12h5M10 16h5"/>',
  key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/>',
  seal: '<circle cx="12" cy="10" r="6"/><path d="M9 15l-2 6 5-2 5 2-2-6"/>',
};
/** Sample traffic: which city, whether it travels to Tehran, icon and colour. Texts are in messages. */
const EVENTS: { city: number; home: boolean; icon: Icon; color: string }[] = [
  { city: 0, home: true, icon: 'pay', color: '#e3a628' },
  { city: 2, home: false, icon: 'doc', color: '#1ba7a8' },
  { city: 4, home: true, icon: 'vote', color: '#0f7c63' },
  { city: 1, home: false, icon: 'pay', color: '#e3a628' },
  { city: 3, home: true, icon: 'seal', color: '#a3172f' },
  { city: 5, home: true, icon: 'key', color: '#2546b0' },
];

const along = (c: Pt, t: number) => {
  const m = ctrl(c),
    u = 1 - t;
  return [0, 1].map((k) => u * u * TEHRAN[k] + 2 * u * t * m[k] + t * t * c[k]) as [number, number];
};

export function Abroad({ c, globe }: { c: SiteCopy['abroad']; globe: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [feed, setFeed] = useState<{ key: number; e: number }[]>([{ key: 0, e: 5 }]);

  useEffect(() => {
    const svg = ref.current!.querySelector('svg')!;
    const arcs = [...svg.querySelectorAll('.arc')];
    const pkt = svg.querySelector('#pkt')!,
      pings = svg.querySelector('#pings')!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const id = requestAnimationFrame(() => setFeed([0, 1, 2, 3].map((e) => ({ key: e + 1, e }))));
      return () => cancelAnimationFrame(id);
    }
    let next = 0,
      n = 0,
      live = false,
      start = 0,
      cur: number | null = null,
      timer = 0,
      raf = 0;
    const ping = ([x, y]: Pt) => {
      pings.insertAdjacentHTML('beforeend', `<circle class="ping" cx="${x}" cy="${y}" r="10"/>`);
      setTimeout(() => pings.firstChild?.remove(), 1300);
    };
    const step = (ts: number) => {
      if (!live) return;
      if (cur === null) {
        cur = next++ % EVENTS.length;
        start = ts;
        arcs.forEach((a, i) => a.classList.toggle('hl', i === EVENTS[cur!].city));
      }
      const ev = EVENTS[cur],
        city = CITIES[ev.city];
      const k = Math.min(1, (ts - start) / 1400),
        e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const [x, y] = along(city, ev.home ? 1 - e : e);
      pkt.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      pkt.setAttribute('opacity', k < 1 ? '1' : '0');
      if (k < 1) {
        raf = requestAnimationFrame(step);
        return;
      }
      ping(ev.home ? TEHRAN : city);
      const done = { key: ++n, e: cur };
      setFeed((f) => [done, ...f].slice(0, 4));
      cur = null;
      timer = window.setTimeout(() => {
        raf = requestAnimationFrame(step);
      }, 1100);
    };
    const stop = () => {
      live = false;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      cur = null;
      pkt.setAttribute('opacity', '0');
    };
    const io = new IntersectionObserver(([en]) => {
      if (en.isIntersecting && !live) {
        live = true;
        raf = requestAnimationFrame(step);
      } else if (!en.isIntersecting) stop();
    });
    io.observe(svg);
    return () => {
      io.disconnect();
      stop();
    };
  }, []);

  return (
    <section id="abroad" className="band" data-scene>
      <div className="wrap">
        <div className="head">
          <div>
            <Kicker>{c.kicker}</Kicker>
            <h2>{c.h}</h2>
          </div>
          <p className="lead">{c.lead}</p>
        </div>
        <div className="live">
          <div className="globe" ref={ref}>
            <Art svg={globe} id="globe" viewBox="0 0 1000 340" label={c.aria} />
          </div>
          <div className="feed">
            <div className="fh">
              <i />
              {c.live}
            </div>
            <ul id="feed">
              {feed.map(({ key, e }) => (
                <li key={key}>
                  <span className="ic" style={{ '--c': EVENTS[e].color } as CSSProperties}>
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      dangerouslySetInnerHTML={{ __html: ICONS[EVENTS[e].icon] }}
                    />
                  </span>
                  <span>
                    <b>{c.events[e][0]}</b>
                    <em>{c.events[e][1]}</em>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="facts">
          {c.facts.map(([h, t]) => (
            <div key={h}>
              <b>{h}</b>
              <span>{t}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
