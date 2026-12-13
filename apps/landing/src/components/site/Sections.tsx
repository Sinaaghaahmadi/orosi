import type { CSSProperties } from 'react';
import type { SiteCopy } from '@/copy';
import { cells, sealSvg, towerSvg, windowSvg } from '@/art/site';
import { rng } from '@/art/rng';
import { Link } from '@/i18n/navigation';
import { Art, Kicker, Mark } from '../Bits';

const v = (o: Record<string, string | number>) => o as CSSProperties;

/** The orosi itself: its lower sash rises with the scroll and coloured light spills onto the floor. */
export function Hero({ c }: { c: SiteCopy['hero'] }) {
  return (
    <section id="window" className="tall" data-scene>
      <div className="stick" id="heroStick">
        <div className="hero">
          <h1>{c.h}</h1>
          <p className="lead">{c.lead}</p>
          <div className="cta">
            <a className="btn gold" href="#invite">
              {c.cta}
            </a>
            <a className="btn ghost" href="#tower">
              {c.how}
            </a>
          </div>
        </div>
        <div className="winbox">
          <div className="spill" />
          <Art svg={windowSvg()} viewBox="0 0 600 900" label={c.aria} />
        </div>
        <ol className="story" id="story">
          {c.story.map((s, i) => (
            <li key={i} className={i ? undefined : 'now'}>
              {s}
            </li>
          ))}
        </ol>
        <div className="hint">
          {c.hint}
          <i />
        </div>
      </div>
    </section>
  );
}

const FUNDS = [
  ['#e3a628', 92],
  ['#1ba7a8', 71],
  ['#a3172f', 48],
] as const;

export function Tower({ c }: { c: SiteCopy['tower'] }) {
  return (
    <section id="tower" className="tall" data-scene>
      <div className="stick">
        <div className="tcopy">
          <Kicker>{c.kicker}</Kicker>
          <h2>{c.h}</h2>
          <p className="lead">{c.lead}</p>
        </div>
        <div className="towerfig">
          <Art svg={towerSvg()} viewBox="0 0 400 760" label={c.aria} />
        </div>
        <div className="tstats">
          <div className="big">
            <span id="pct" suppressHydrationWarning />
          </div>
          <div className="cap">{c.cap}</div>
          <div className="minis">
            {c.minis.map(([n, l]) => (
              <div key={l}>
                <b>{n}</b>
                <span>{l}</span>
              </div>
            ))}
          </div>
          <div className="cap" style={{ marginTop: 22 }}>
            {c.fundsCap}
          </div>
          <div className="funds">
            {c.funds.map(([name, amt], i) => (
              <div key={name} className="fund">
                <span>{name}</span>
                <div className="tr">
                  <div className="fl" style={v({ '--w': FUNDS[i][1], '--c': FUNDS[i][0] })} />
                </div>
                <span>{amt}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Row 5 was entered twice; row 7 reverses it. Both stay. */
const ROW_CLASS: Record<number, string> = { 5: 'flag', 7: 'rev' };

export function Ledger({ c }: { c: SiteCopy['ledger'] }) {
  return (
    <section id="ledger" className="tall" data-scene>
      <div className="stick">
        <div className="book">
          <div className="txt">
            <Kicker>{c.kicker}</Kicker>
            <h2>{c.h}</h2>
            <p className="lead">{c.lead}</p>
            <div className="badge">{c.badge}</div>
          </div>
          <div className="page">
            <h3>{c.title}</h3>
            <table className="rows">
              <tbody id="rows">
                {c.rows.map(([d, t, f, a], i) => (
                  <tr key={i} className={ROW_CLASS[i]}>
                    <td className="d">{d}</td>
                    <td data-note={c.note}>{t}</td>
                    <td className="f">{f}</td>
                    <td>{a}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="lock">
              <svg width="16" height="20" viewBox="0 0 16 20" aria-hidden="true">
                <rect x="1" y="8" width="14" height="11" rx="2" fill="#7d5d27" />
                <path d="M4 8V5a4 4 0 0 1 8 0v3" fill="none" stroke="#7d5d27" strokeWidth="2" />
              </svg>
              {c.lock}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const TILE_ICONS = [
  <path key="a" d="M11 5h14l6 6v24H11Z M25 5v6h6M16 18h10M16 23h10M16 28h6" />,
  <g key="b">
    <path d="M6 28a14 14 0 0 1 28 0M20 28l7-9" />
    <circle cx="20" cy="28" r="2.5" />
  </g>,
  <g key="c">
    <circle cx="20" cy="20" r="13" />
    <path d="M15 15l10 10M25 15L15 25" />
  </g>,
];

export function Seals({ c }: { c: SiteCopy['seals'] }) {
  return (
    <section id="seals" className="tall" data-scene>
      <div className="stick">
        <div>
          <Kicker>{c.kicker}</Kicker>
          <h2>{c.h}</h2>
          <p className="lead">{c.lead}</p>
          <div className="tiles">
            {c.tiles.map((t, i) => (
              <div key={t}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  {TILE_ICONS[i]}
                </svg>
                <span>{t}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="inv">
          <div className="paid" id="paid">
            {c.paid}
          </div>
          <div className="t">
            <b>{c.title}</b>
            <span style={{ color: '#7d5d27' }}>{c.doc}</span>
          </div>
          <div className="amt">{c.amount}</div>
          <div style={{ color: '#7d5d27', fontSize: 14 }}>{c.attached}</div>
          <div className="slots" id="slots">
            {c.who.map((w, k) => (
              <div key={w} className="slot" style={v({ '--r': ['-9deg', '6deg', '-3deg'][k] })}>
                <div className="ring" dangerouslySetInnerHTML={{ __html: sealSvg(k, c.wax[k]) }} />
                <span className="who">{w}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Each role's window differs a little: its arch, its lattice and the light through it (cols, rows, cell w, cell h). */
const PANE_GRID: [number, number, number, number][] = [
  [5, 4, 60, 50],
  [6, 5, 50, 40],
  [4, 4, 75, 50],
];

export function Roles({ c }: { c: SiteCopy['roles'] }) {
  return (
    <section id="roles" className="band" data-scene>
      <div className="wrap">
        <div className="head">
          <div>
            <Kicker>{c.kicker}</Kicker>
            <h2>{c.h}</h2>
          </div>
          <p className="lead">{c.lead}</p>
        </div>
        <div className="panes">
          {c.panes.map((p, k) => (
            <article
              key={p.h}
              className={`pane pane-${k}`}
              style={v({ '--o': [90, 160, 230][k] })}
              tabIndex={0}
            >
              <div className="glass">
                <div className="lt" />
                <Art
                  svg={cells(rng(31 + k * 7), 0, 0, ...PANE_GRID[k % 3])}
                  viewBox="0 0 300 200"
                  preserveAspectRatio="none"
                />
              </div>
              <div className="in">
                <h3>{p.h}</h3>
                <div className="sub">{p.sub}</div>
                <ul>
                  {p.li.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Plaque({ c }: { c: SiteCopy['plaque'] }) {
  return (
    <section id="plaque" className="band" data-scene>
      <div className="wrap pl">
        <div>
          <Kicker>{c.kicker}</Kicker>
          <h2>{c.h}</h2>
          <div className="path3">
            {c.path.map((p, i) =>
              i < 3 ? (
                <div key={p}>
                  <i>✓</i>
                  {p}
                </div>
              ) : (
                <div key={p} className="to">
                  <i />
                  {p}
                </div>
              ),
            )}
          </div>
          <p className="lead">{c.lead}</p>
          <div className="ritual">
            <b>{c.ritualH}</b>
            <span>{c.ritual}</span>
          </div>
        </div>
        <div className="stone">
          <div className="brass" id="brass">
            <div>
              <span>{c.brass[0]}</span>
              <hr />
              <b>{c.brass[1]}</b>
              <hr />
              <span>{c.brass[2]}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Tale({ c }: { c: SiteCopy['tale'] }) {
  return (
    <section id="tale" className="band">
      <div className="wrap storyb">
        <Link className="sarch" href="/story" aria-label={c.h}>
          <Mark />
        </Link>
        <div>
          <h2>{c.h}</h2>
          <p className="lead">{c.lead}</p>
          <Link className="btn gold" href="/story">
            {c.cta}
          </Link>
        </div>
      </div>
    </section>
  );
}

export function Footer({ c }: { c: SiteCopy['foot'] }) {
  return (
    <footer>
      <div className="wrap ft">
        <a className="brand" href="#window">
          <Mark />
          <b>اُرُسی</b>
        </a>
        <p>{c.line}</p>
        <p className="love">
          {c.made}{' '}
          <svg className="heart" viewBox="0 0 24 22" role="img" aria-label={c.heart}>
            <path
              d="M12 21C5 15.5 1 11.8 1 7.2 1 3.8 3.6 1.3 6.8 1.3c2.1 0 3.9 1.1 5.2 2.9 1.3-1.8 3.1-2.9 5.2-2.9C20.4 1.3 23 3.8 23 7.2c0 4.6-4 8.3-11 13.8Z"
              fill="#e0213f"
            />
          </svg>{' '}
          {c.by}
        </p>
      </div>
    </footer>
  );
}
