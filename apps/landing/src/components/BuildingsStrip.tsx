'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { DISTRICTS, TOWERS, faDigits, type DistrictKey, type Tower } from '@/data/towers';

function Glyph({ tw }: { tw: Tower }) {
  const w = 72, h = 132;
  if (!tw.fl) {
    const bx = w * 0.28, bw = w * 0.44, by = h * 0.3, bh = h * 0.67;
    return (
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <g stroke="currentColor" strokeWidth="1" fill="none"><rect x={bx} y={by} width={bw} height={bh} /><line x1={bx + bw / 3} y1={by} x2={bx + bw / 3} y2={by + bh} /><line x1={bx + 2 * bw / 3} y1={by} x2={bx + 2 * bw / 3} y2={by + bh} /><line x1={bx} y1={by + bh / 3} x2={bx + bw} y2={by + bh / 3} /><line x1={bx} y1={by + 2 * bh / 3} x2={bx + bw} y2={by + 2 * bh / 3} /></g>
        <line x1={w * 0.1} y1={h - 2} x2={w * 0.9} y2={h - 2} stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  const n = tw.fl, gap = Math.min(6, (h - 8) / n), top = h - 4 - n * gap;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => { const y = h - 4 - i * gap; const wid = i % 4 === 0 ? w * 0.66 : w * 0.5; return <line key={i} x1={(w - wid) / 2} y1={y} x2={(w + wid) / 2} y2={y} stroke="currentColor" strokeWidth="1.2" />; })}
      <line x1={w * 0.1} y1={h - 2} x2={w * 0.9} y2={h - 2} stroke="currentColor" strokeWidth="2" />
      <line x1={w / 2} y1={top} x2={w / 2} y2={top - 10} stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/** Horizontal strip of floor-glyph cards, filterable by district, draggable with a mouse. */
export function BuildingsStrip({ limit, withFilters = false }: { limit?: number; withFilters?: boolean }) {
  const t = useTranslations('bd');
  const locale = useLocale() as 'fa' | 'en';
  const [filter, setFilter] = useState<'all' | DistrictKey>('all');
  const stripRef = useRef<HTMLDivElement>(null);
  const n = (v: number) => (locale === 'en' ? String(v) : faDigits(v));

  useEffect(() => {
    const s = stripRef.current!;
    let down = false, sx = 0, sl = 0, moved = false;
    const onDown = (e: PointerEvent) => { if (e.pointerType === 'touch') return; down = true; moved = false; sx = e.clientX; sl = s.scrollLeft; s.classList.add('drag'); };
    const onMove = (e: PointerEvent) => { if (!down) return; const dx = e.clientX - sx; if (Math.abs(dx) > 3) moved = true; s.scrollLeft = sl - dx; };
    const onUp = () => { down = false; s.classList.remove('drag'); };
    const onClick = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); } };
    s.addEventListener('pointerdown', onDown); window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); s.addEventListener('click', onClick, true);
    return () => { s.removeEventListener('pointerdown', onDown); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); s.removeEventListener('click', onClick, true); };
  }, []);

  const list = limit ? TOWERS.slice(0, limit) : TOWERS;
  return (
    <>
      {withFilters && (
        <div className="wrap">
          <div className="filters r" role="group" aria-label={t('filterAria')}>
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{t('all')}</button>
            {DISTRICTS.map((d) => <button key={d.k} type="button" aria-pressed={filter === d.k} onClick={() => setFilter(d.k)}>{d[locale]}</button>)}
          </div>
        </div>
      )}
      <div className="wrap">
        <div className="strip-wrap">
          <div className="strip r" ref={stripRef}>
            {list.map((tw) => {
              const dist = DISTRICTS.find((d) => d.k === tw.d)!;
              const hidden = filter !== 'all' && filter !== tw.d;
              return (
                <article key={tw.en} className={`tcard ${hidden ? 'hide' : ''}`}>
                  <div className="glyph">
                    <Glyph tw={tw} />
                    <span className="n">
                      {tw.fl ? (<>{n(tw.fl)} {t('floors')}{tw.un ? <><br />{n(tw.un)} {t('units')}</> : null}</>) : t('na')}
                    </span>
                  </div>
                  <div className="meta"><span className="dist">{dist[locale]}</span><h3>{tw[locale]}</h3><p>{locale === 'en' ? tw.den : tw.dfa}</p></div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
