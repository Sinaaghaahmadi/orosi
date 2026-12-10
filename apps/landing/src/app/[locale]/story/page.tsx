import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { storyArt } from '@/art/story';
import { Art, Defs, Mark } from '@/components/Bits';
import { Anatomy, ColorRoom } from '@/components/story/Interactive';
import { StoryFx } from '@/components/story/StoryFx';
import { storyCopy, type StoryCopy } from '@/copy';
import { digits } from '@/digits';
import { Link } from '@/i18n/navigation';
import '../../story.css';

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const c = await storyCopy(locale);
  return {
    title: { absolute: c.title },
    description: c.desc,
    alternates: { languages: { fa: '/story', en: '/en/story' } },
    openGraph: {
      title: c.title,
      description: c.desc,
      locale: locale === 'fa' ? 'fa_IR' : 'en_GB',
      type: 'article',
    },
  };
}

type Chapter = StoryCopy['c1'];
const No = ({ c }: { c: { no: string; label: string } }) => (
  <div className="no">
    <i>
      <span>{c.no}</span>
    </i>
    {c.label}
  </div>
);

function Page({
  id,
  c,
  svg,
  viewBox = '0 0 500 400',
  flip,
  dark,
  children,
}: {
  id: string;
  c: Chapter;
  svg: string;
  viewBox?: string;
  flip?: boolean;
  dark?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section
      className="band"
      id={id}
      data-scene
      style={dark ? { background: 'var(--bg2)' } : undefined}
    >
      <div className={`wrap ch${flip ? ' flip' : ''}`}>
        <div>
          <No c={c} />
          <h2>{c.h}</h2>
          {c.p.map((p, i) => (
            <p
              key={i}
              style={children && i === c.p.length - 1 ? { color: 'var(--gold2)' } : undefined}
            >
              {p}
            </p>
          ))}
          {children}
        </div>
        <div>
          <div className="pic">
            <Art svg={svg} viewBox={viewBox} label={c.aria} />
          </div>
          <div className="cap">{c.cap}</div>
        </div>
      </div>
    </section>
  );
}

export default async function StoryPage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await storyCopy(locale);
  const art = storyArt(digits(locale));
  return (
    <div className="st">
      <Defs />
      <header className="nav">
        <a className="brand" href="#hero" aria-label={c.title}>
          <Mark />
          <b>اُرُسی</b>
        </a>
        <Link className="back" href="/">
          {c.back}
        </Link>
      </header>
      <main>
        <section id="hero" data-scene>
          <Art
            className="scene"
            svg={art.hero}
            viewBox="0 0 1600 1000"
            preserveAspectRatio="xMidYMax slice"
          />
          <div className="t">
            <h1>{c.title}</h1>
            <p className="lead">{c.lead}</p>
            <nav className="toc" aria-label={c.tocLabel}>
              {c.toc.map((x) => (
                <a key={x.href} href={x.href}>
                  {x.t}
                </a>
              ))}
            </nav>
          </div>
        </section>

        <Page id="c1" c={c.c1} svg={art.p1} />

        <section className="band" id="c2" data-scene style={{ background: 'var(--bg2)' }}>
          <div className="wrap">
            <No c={c.c2} />
            <h2>{c.c2.h}</h2>
            {c.c2.p.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <div className="cards">
              {c.c2.cards.map((x, i) => (
                <div key={x.h} className="card">
                  <div className="art">
                    <Art svg={[art.n1, art.n2, art.n3][i]} viewBox="0 0 300 150" />
                  </div>
                  <div className="in">
                    <b>{x.h}</b>
                    <p>{x.p}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="quote">
              <span lang="fa" dir="rtl">
                {c.c2.quote}
              </span>
              <small>{c.c2.quoteBy}</small>
            </div>
          </div>
        </section>

        <Page id="c3" c={c.c3} svg={art.p3} flip />
        <Page id="c4" c={c.c4} svg={art.p4} dark />

        <section className="band" id="c5" data-scene>
          <div className="wrap">
            <No c={c.c5} />
            <h2>{c.c5.h}</h2>
            {c.c5.p.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <Anatomy c={c.c5} svg={art.p5} locale={locale} />
          </div>
        </section>

        <Page id="c6" c={c.c6} svg={art.p6} viewBox="0 0 400 400" flip dark />

        <section className="band" id="c7" data-scene>
          <ColorRoom c={c.c7} svg={art.p7}>
            <No c={c.c7} />
            <h2>{c.c7.h}</h2>
            {c.c7.p.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </ColorRoom>
        </section>

        <section id="day" data-scene>
          <div className="stick">
            <div>
              <No c={c.day} />
              <h2>{c.day.h}</h2>
              <ol className="hours" id="hours">
                {c.day.hours.map((h, i) => (
                  <li key={h.h} className={i ? undefined : 'now'}>
                    <b>{h.h}</b> {h.p}
                  </li>
                ))}
              </ol>
            </div>
            <div className="pic">
              <Art
                id="p8"
                svg={art.p8}
                viewBox="0 0 600 500"
                preserveAspectRatio="xMidYMid slice"
                label={c.day.aria}
              />
            </div>
          </div>
        </section>

        <Page id="c9" c={c.c9} svg={art.p9} flip />

        <section className="band" style={{ background: 'var(--bg2)' }}>
          <div className="wrap">
            <h2>{c.tl.h}</h2>
            <div className="tl">
              {c.tl.items.map((x) => (
                <div key={x.h}>
                  <b>{x.h}</b>
                  <span>{x.p}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <Page id="today" c={c.today} svg={art.p10}>
          <Link className="btn" href="/">
            {c.today.cta}
          </Link>
        </Page>

        <section className="band src">
          <div className="wrap">
            <b style={{ color: 'var(--gold2)' }}>{c.src.h}</b>
            <ol>
              {c.src.items.map((x) => (
                <li key={x.href}>
                  {x.t}: <a href={x.href}>{x.link}</a>
                </li>
              ))}
            </ol>
            <p>{c.src.note}</p>
          </div>
        </section>
      </main>
      <footer>{c.footer}</footer>
      <StoryFx />
    </div>
  );
}
