'use client';
import { useState, type CSSProperties } from 'react';
import { GL, ZODIAC } from '@/art/site';
import type { SiteCopy } from '@/copy';
import { Kicker } from '../Bits';

const CLOSED = 9; // Farvardin to Azar are closed
const CURRENT = 9; // Dey is open
/** Sample figures, in millions of toman. */
const SAMPLE = [
  [431, 352],
  [424, 318],
  [438, 377],
  [429, 301],
  [445, 364],
  [433, 329],
  [427, 391],
  [441, 346],
  [432, 357],
];

export function Year({ c, locale }: { c: SiteCopy['year']; locale: string }) {
  const [sel, setSel] = useState(8);
  const fill = (s: string, i: number) =>
    s
      .replace('{m}', c.months[i])
      .replace('{s}', c.signs[i])
      .replace('{n}', c.months[(i + 1) % 12]);
  const amt = (n: number) =>
    c.amt.replace('{v}', n.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-GB'));
  const [inn, out] = SAMPLE[sel] ?? [0, 0];
  return (
    <section id="year" className="band" data-scene>
      <div className="wrap">
        <div className="head">
          <div>
            <Kicker>{c.kicker}</Kicker>
            <h2>{c.h}</h2>
          </div>
          <div>
            <p className="lead">{c.lead}</p>
            <div className="legend">
              {c.legend.map((l, i) => (
                <span key={l}>
                  <i className={`lg${i + 1}`} />
                  {l}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="yr">
          <div className="months" id="months">
            {c.months.map((m, i) => (
              <button
                key={m}
                type="button"
                className={`mo${i === CURRENT ? ' cur' : ''}${i === sel ? ' sel' : ''}`}
                style={{ '--c': GL[i % GL.length] } as CSSProperties}
                title={c.signOf.replace('{s}', c.signs[i])}
                aria-pressed={i === sel}
                onClick={() => setSel(i)}
              >
                <svg
                  viewBox="0 0 40 40"
                  aria-hidden="true"
                  dangerouslySetInnerHTML={{ __html: ZODIAC[i] }}
                />
                {m}
              </button>
            ))}
          </div>
          <div className="rep" aria-live="polite">
            {sel < CLOSED ? (
              <>
                <h3>{fill(c.closedH, sel)}</h3>
                <div className="st">{fill(c.closedBy, sel)}</div>
                <div className="kv">
                  <span>{c.in}</span>
                  <b>{amt(inn)}</b>
                  <span>{c.out}</span>
                  <b>{amt(out)}</b>
                  <span>{c.gap}</span>
                  <b>{c.zero}</b>
                  <span className="tot">{c.carry}</span>
                  <b className="tot">{amt(inn - out)}</b>
                </div>
                <p className="note">{c.closedNote}</p>
              </>
            ) : sel === CURRENT ? (
              <>
                <h3>{fill(c.nowH, sel)}</h3>
                <div className="st">{c.nowSt}</div>
                <div className="kv">
                  <span>{c.issued}</span>
                  <b>{amt(432)}</b>
                  <span>{c.collected}</span>
                  <b>{amt(305)}</b>
                  <span>{c.waiting}</span>
                  <b>{c.docs}</b>
                </div>
                <p className="note">{c.nowNote}</p>
              </>
            ) : (
              <>
                <h3>{fill(c.nextH, sel)}</h3>
                <div className="st">{c.nextSt}</div>
                <p className="note">{c.nextNote}</p>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
