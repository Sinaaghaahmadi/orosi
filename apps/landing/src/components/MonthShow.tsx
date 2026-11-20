'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface Beat {
  id: string;
  date: string;
  title: string;
  text: string;
  promise: string;
}

/** Pinned phone + dated beats. Scrolling a beat into the middle of the viewport switches the screen. */
export function MonthShow({ beats, screens, phoneLabel }: { beats: Beat[]; screens: ReactNode[]; phoneLabel: string }) {
  const [active, setActive] = useState(0);
  const beatsRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = beatsRef.current!;
    const items = Array.from(root.querySelectorAll<HTMLElement>('.beat'));
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i)); }),
      { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
    );
    items.forEach((b) => io.observe(b));
    let ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const bb = root.getBoundingClientRect();
        const p = Math.max(0, Math.min(1, (window.innerHeight * 0.5 - bb.top) / bb.height));
        if (lineRef.current) lineRef.current.style.height = p * 100 + '%';
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    return () => { io.disconnect(); window.removeEventListener('scroll', onScroll); };
  }, []);

  const current = beats[active];
  return (
    <div className="show">
      <div className="stage">
        <div className="daylbl" aria-live="polite"><b id="dayBig">{current.date}</b><small id="daySmall">{current.title}</small></div>
        <div className="phone" role="img" aria-label={phoneLabel}>
          <div className="glass" id="screens">
            {screens.map((s, i) => (
              <div key={i} className={`screen ${i === active ? 'on' : ''}`} data-i={i}>{s}</div>
            ))}
          </div>
        </div>
      </div>
      <div className="beats" id="beats" ref={beatsRef}>
        <i className="line" ref={lineRef as React.RefObject<HTMLElement>} />
        {beats.map((b, i) => (
          <article
            key={b.id}
            className={`beat ${i === active ? 'on' : ''}`}
            data-i={i}
            onClick={(e) => { setActive(i); (e.currentTarget as HTMLElement).scrollIntoView({ block: 'center', behavior: 'smooth' }); }}
          >
            <div className="date"><span>{b.date}</span><i>{b.id}</i></div>
            <h3>{b.title}</h3>
            <p>{b.text}</p>
            <span className="prom">{b.promise}</span>
          </article>
        ))}
      </div>
    </div>
  );
}
