'use client';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { StoryCopy } from '@/copy';
import { digits } from '@/digits';
import { Art } from '../Bits';

/** The numbered window: pick a part to light it up. */
export function Anatomy({ c, svg, locale }: { c: StoryCopy['c5']; svg: string; locale: string }) {
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const num = digits(locale);
  useEffect(() => {
    ref.current?.querySelectorAll('.hot').forEach((h, i) => h.classList.toggle('on', i === sel));
  }, [sel]);
  return (
    <div className="anat">
      <div className="pic" ref={ref}>
        <Art svg={svg} viewBox="0 0 400 500" label={c.aria} />
      </div>
      <ul className="parts">
        {c.parts.map((p, i) => (
          <li key={p.h}>
            <button
              type="button"
              className={i === sel ? 'on' : undefined}
              aria-pressed={i === sel}
              onClick={() => setSel(i)}
              onMouseEnter={() => setSel(i)}
            >
              <i>{num(i + 1)}</i>
              <span>
                <b>{p.h}.</b> {p.p}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const GLASS = ['#c4223f', '#2a56d6', '#16a37f', '#f0b429'];

/** The room whose light follows the chosen glass. */
export function ColorRoom({
  c,
  svg,
  children,
}: {
  c: StoryCopy['c7'];
  svg: string;
  children: ReactNode;
}) {
  const [sel, setSel] = useState(0);
  return (
    <div className="wrap ch">
      <div>
        {children}
        <div className="swatches">
          {c.colors.map((x, i) => (
            <button
              key={x.h}
              type="button"
              className={`sw${i === sel ? ' on' : ''}`}
              aria-pressed={i === sel}
              style={{ '--c': GLASS[i] } as CSSProperties}
              onClick={() => setSel(i)}
            >
              <i />
              {x.h}
            </button>
          ))}
        </div>
        <p id="cnote" aria-live="polite">
          {c.colors[sel].h}: {c.colors[sel].p}
        </p>
      </div>
      <div>
        <div className="pic">
          <Art
            svg={svg}
            viewBox="0 0 500 400"
            label={c.aria}
            style={{ '--rc': GLASS[sel] } as CSSProperties}
          />
        </div>
        <div className="cap">{c.cap}</div>
      </div>
    </div>
  );
}
