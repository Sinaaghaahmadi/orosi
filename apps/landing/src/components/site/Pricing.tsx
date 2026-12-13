'use client';
import { useState } from 'react';
import type { SiteCopy } from '@/copy';
import { digits } from '@/digits';
import { clampUnits, FREE_MONTHS, PLAN_RATES, quote, TERMS, UNITS } from '@/pricing';
import { Kicker } from '../Bits';

/**
 * Plans and a price calculator: units × the plan's rate, less the discount for a longer term.
 * Features not built yet carry a "soon" tag so the page never promises what the panel lacks.
 */
export function Pricing({ c, locale }: { c: SiteCopy['pricing']; locale: string }) {
  const num = digits(locale);
  const [units, setUnits] = useState<number>(UNITS.initial);
  const [typed, setTyped] = useState<string>(num(UNITS.initial));
  const [t, setT] = useState(TERMS.length - 1);
  const term = TERMS[t];

  const set = (n: number) => {
    const v = Math.min(Math.max(n, UNITS.min), UNITS.max);
    setUnits(v);
    setTyped(num(v));
  };
  const fill = (s: string, v: Record<string, string>) =>
    Object.entries(v).reduce((a, [k, x]) => a.replaceAll(`{${k}}`, x), s);

  return (
    <section id="pricing" className="band">
      <div className="wrap">
        <div className="prhead">
          <div>
            <Kicker>{c.kicker}</Kicker>
            <h2>{c.h}</h2>
          </div>
          <p className="lead">{c.lead}</p>
          <span className="free">{fill(c.free, { free: num(FREE_MONTHS) })}</span>
        </div>

        <div className="calc">
          <div className="calc-row">
            <label htmlFor="pr-units">
              {c.unitsQ}
              <small>{fill(c.unitsHint, { min: num(UNITS.min) })}</small>
            </label>
            <div className="stepper">
              <button
                type="button"
                aria-label={c.less}
                onClick={() => set(units - 1)}
                disabled={units <= UNITS.min}
              >
                −
              </button>
              <input
                id="pr-units"
                type="text"
                inputMode="numeric"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onBlur={() => set(clampUnits(typed))}
                onKeyDown={(e) => e.key === 'Enter' && set(clampUnits(typed))}
              />
              <button
                type="button"
                aria-label={c.more}
                onClick={() => set(units + 1)}
                disabled={units >= UNITS.max}
              >
                +
              </button>
            </div>
          </div>
          <div className="calc-row">
            <span id="pr-term">{c.termQ}</span>
            <div className="seg" role="radiogroup" aria-labelledby="pr-term">
              {TERMS.map((x, i) => (
                <button
                  key={x.months}
                  type="button"
                  role="radio"
                  aria-checked={i === t}
                  className={i === t ? 'on' : undefined}
                  onClick={() => setT(i)}
                >
                  {c.terms[i]}
                  {x.off > 0 && <small>{fill(c.off, { n: num(x.off) })}</small>}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="plans">
          {c.plans.map((p, i) => {
            const q = quote(PLAN_RATES[i], units, term);
            return (
              <article key={p.name} className={`plan${i === 1 ? ' mid' : ''}`}>
                <div className="arch" aria-hidden="true" />
                <h3>{p.name}</h3>
                <p className="for">{p.for}</p>
                <div className="price">
                  <b>{num(q.monthly)}</b>
                  <span>{c.perMonth}</span>
                </div>
                <p className="sub">
                  {fill(c.perUnit, { n: num(q.perUnit) })}
                  <br />
                  {fill(c.upfront, { n: num(q.upfront), m: num(term.months) })}
                </p>
                <p className="inc">{p.inc}</p>
                <ul>
                  {(p.li as { t: string; soon?: boolean }[]).map((x) => (
                    <li key={x.t}>
                      <span>{x.t}</span>
                      {x.soon ? <em>{c.soon}</em> : null}
                    </li>
                  ))}
                </ul>
                <a className={`btn ${i === 1 ? 'gold' : 'ghost'}`} href="#invite">
                  {c.cta}
                </a>
              </article>
            );
          })}
        </div>
        <p className="unsure">{fill(c.unsure, { free: num(FREE_MONTHS) })}</p>

        <ul className="vows">
          {c.vows.map(([b, s]) => (
            <li key={b}>
              <b>{b}</b>
              <span>{s}</span>
            </li>
          ))}
        </ul>

        <div className="prfaq">
          <h3>{c.faqH}</h3>
          {c.faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{fill(a, { free: num(FREE_MONTHS) })}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
