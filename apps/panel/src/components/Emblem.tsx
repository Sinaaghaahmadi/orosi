import { useId } from 'react';

/** The orosi mark: an arched sash window. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 52"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 21C4 11 13 6 20 2 27 6 36 11 36 21V50H4Z" />
      <path d="M4 21H36M4 36H36M20 21V50M20 21 9 11M20 21 20 4M20 21 31 11" />
      <path d="M20 39 24 43 20 47 16 43Z" fill="currentColor" />
    </svg>
  );
}

/** Six glass colours per entrance: the same window, its glass a little different for each door. */
export const GLASS = {
  home: ['#a3172f', '#1ba7a8', '#2546b0', '#e3a628', '#0f7c63', '#6e1f5a'],
  office: ['#e3a628', '#2546b0', '#0f7c63', '#a3172f', '#1d3a8a', '#b8862a'],
  desk: ['#1ba7a8', '#0f7c63', '#2546b0', '#e3a628', '#17606b', '#3f8f6e'],
  crew: ['#c8611f', '#a3172f', '#e3a628', '#6e1f5a', '#8a3d17', '#2546b0'],
} as const;

/** A small jewel-glass window, for the sign-in and offline screens. */
export function GlassWindow({ className, glass = GLASS.home }: { className?: string; glass?: readonly string[] }) {
  const clip = useId();
  return (
    <svg className={className} viewBox="0 0 120 164" aria-hidden="true">
      <clipPath id={clip}>
        <path d="M8 62C8 32 38 16 60 6 82 16 112 32 112 62V152H8Z" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width="120" height="164" fill="#0b0d22" />
        <g stroke="#d8b46a" strokeWidth="1.2">
          {Array.from({ length: 8 }, (_, i) => {
            const a = (k: number) => Math.PI + (k * Math.PI) / 8;
            const pt = (k: number) =>
              `${(60 + 80 * Math.cos(a(k))).toFixed(1)} ${(62 + 80 * Math.sin(a(k))).toFixed(1)}`;
            return (
              <path
                key={i}
                d={`M60 62L${pt(i)}L${pt(i + 1)}Z`}
                fill={glass[[2, 0, 1][i % 3]]}
                opacity=".9"
              />
            );
          })}
          <path d="M40 62A20 20 0 0 1 80 62Z" fill="#e3a628" />
          {Array.from({ length: 12 }, (_, i) => {
            const x = 8 + (i % 4) * 26,
              y = 62 + Math.floor(i / 4) * 30;
            return (
              <g key={i}>
                <rect
                  x={x}
                  y={y}
                  width="26"
                  height="30"
                  fill={glass[(i * 5 + 1) % 6]}
                  opacity=".9"
                />
                <path
                  d={`M${x + 13} ${y + 3}L${x + 23} ${y + 15}L${x + 13} ${y + 27}L${x + 3} ${y + 15}Z`}
                  fill={glass[(i * 7 + 3) % 6]}
                />
              </g>
            );
          })}
        </g>
      </g>
      <path
        d="M8 62C8 32 38 16 60 6 82 16 112 32 112 62V152H8Z"
        fill="none"
        stroke="#3a2012"
        strokeWidth="9"
      />
      <path
        d="M8 62C8 32 38 16 60 6 82 16 112 32 112 62V152H8Z"
        fill="none"
        stroke="#d8b46a"
        strokeWidth="1.6"
      />
      <rect x="0" y="154" width="120" height="7" rx="2" fill="#3a2012" />
      <rect x="0" y="154" width="120" height="1.2" fill="#d8b46a" />
    </svg>
  );
}

const WAX = {
  ruby: ['#a3172f', '#e2576e', '#4d0815'],
  emerald: ['#0f6b54', '#3fb592', '#032a1f'],
  lapis: ['#1f3c99', '#5b7fe0', '#0a1748'],
} as const;
export type WaxColor = keyof typeof WAX;

/** The three emblems of the site: the house (arch), the star, and the scales. */
const EMBLEM: Record<WaxColor, string> = {
  ruby: '<path d="M47 75V57C47 48 54 44 60 40C66 44 73 48 73 57V75Z" stroke-width="3"/><path d="M47 57H73M60 57V75M60 57L52 48M60 57V42M60 57L68 48" stroke-width="2.4"/>',
  emerald:
    '<rect x="46" y="46" width="28" height="28" stroke-width="2.4"/><rect x="46" y="46" width="28" height="28" stroke-width="2.4" transform="rotate(45 60 60)"/><circle cx="60" cy="60" r="6" stroke-width="2"/>',
  lapis:
    '<path d="M60 40V78M50 80H70M44 47H76M44 47L37 63M44 47L51 63M76 47L69 63M76 47L83 63" stroke-width="2.6"/><path d="M36 63Q44 71 52 63ZM68 63Q76 71 84 63Z" stroke-width="2"/>',
};

/** An embossed wax seal. With `label` the words run around the rim, as on the site. Decorative: nearby text carries the meaning. */
export function WaxSeal({
  color = 'ruby',
  label,
  className,
}: {
  color?: WaxColor;
  label?: string;
  className?: string;
}) {
  const id = useId();
  const [c, lt, dk] = WAX[color];
  const art = (ink: string) => (
    <>
      <g
        stroke={ink}
        transform={label ? undefined : 'translate(60 60) scale(1.3) translate(-60 -60)'}
        dangerouslySetInnerHTML={{ __html: EMBLEM[color] }}
      />
      {label ? (
        <text fill={ink} style={{ fontFamily: 'var(--font-ui)' }} fontWeight="800" fontSize="10.5">
          <textPath href={`#${id}t`} startOffset="50%" textAnchor="middle">
            {label} · اُرُسی
          </textPath>
        </text>
      ) : null}
    </>
  );
  return (
    <svg className={className} viewBox="-2 -2 126 126" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}w`} cx=".34" cy=".3" r=".8">
          <stop offset="0" stopColor={lt} />
          <stop offset=".45" stopColor={c} />
          <stop offset="1" stopColor={dk} />
        </radialGradient>
        <radialGradient id={`${id}i`} cx=".7" cy=".72" r=".85">
          <stop offset="0" stopColor={lt} stopOpacity=".9" />
          <stop offset=".5" stopColor={c} />
          <stop offset="1" stopColor={dk} />
        </radialGradient>
        {label ? <path id={`${id}t`} d="M60 92A32 32 0 1 1 60.01 92" /> : null}
      </defs>
      <path
        d="M60 5C72 3 80 10 90 14 101 19 108 27 111 38 114 48 118 56 115 67 112 79 109 88 100 97 92 105 83 112 71 114 60 116 50 117 39 112 28 107 19 101 12 90 5 80 3 71 5 59 7 47 8 39 16 29 24 19 31 13 42 9 48 7 53 6 60 5Z"
        fill={`url(#${id}w)`}
      />
      <circle cx="60" cy="60" r="43" fill={dk} opacity=".55" />
      <circle cx="60" cy="60" r="42" fill={`url(#${id}i)`} />
      <circle
        cx="60"
        cy="60"
        r="42"
        fill="none"
        stroke={lt}
        strokeWidth="1.5"
        strokeDasharray="70 200"
        strokeDashoffset="-150"
        opacity=".8"
      />
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <g transform="translate(1.2 1.2)" opacity=".85">
          {art(dk)}
        </g>
        <g transform="translate(-.9 -.9)" opacity=".9">
          {art(lt)}
        </g>
        {art(c)}
      </g>
      <ellipse
        cx="32"
        cy="26"
        rx="8"
        ry="4"
        fill="#fff"
        opacity=".3"
        transform="rotate(-35 32 26)"
      />
    </svg>
  );
}

/** The twelve signs of the zodiac, Farvardin (Aries) to Esfand (Pisces). */
export const ZODIAC = [
  '<path d="M8 15C7 7 17 6 20 17C23 6 33 7 32 15"/><path d="M8 15c0 3 4 4 5 1M32 15c0 3-4 4-5 1"/><path d="M20 17V34"/>',
  '<circle cx="20" cy="25" r="8"/><path d="M7 8c2 9 24 9 26 0"/>',
  '<path d="M9 8Q20 13 31 8M9 32Q20 27 31 32M15 10.5v19M25 10.5v19"/>',
  '<path d="M32 15C28 8 14 8 9 14"/><circle cx="12" cy="15.5" r="3.5"/><path d="M8 25c4 7 18 7 23 1"/><circle cx="28" cy="24.5" r="3.5"/>',
  '<circle cx="12" cy="23" r="5"/><path d="M16 21C13 10 27 6 28 14c1 8-7 11-3 17 2 3 5 2 7 0"/>',
  '<path d="M20 35V7"/><path d="M20 12c-4-1-6-4-6-7 4 1 6 3 6 7ZM20 12c4-1 6-4 6-7-4 1-6 3-6 7ZM20 19c-4-1-6-4-6-7 4 1 6 3 6 7ZM20 19c4-1 6-4 6-7-4 1-6 3-6 7ZM20 26c-4-1-6-4-6-7 4 1 6 3 6 7ZM20 26c4-1 6-4 6-7-4 1-6 3-6 7Z"/>',
  '<path d="M20 6v28M13 34h14M8 11h24M8 11l-4 11M8 11l4 11M32 11l-4 11M32 11l4 11M3 22q5 6 10 0ZM27 22q5 6 10 0Z"/><circle class="f" cx="20" cy="6" r="1.8"/>',
  '<path d="M5 14v14M5 16c0-6 7-6 7 0v12M12 16c0-6 7-6 7 0v11c0 5 6 6 9 2"/><path d="M24 27l5 2-1-5"/>',
  '<path d="M9 31L31 9M23 9h8v8"/><path d="M8 18c4-7 10-10 14-10M18 32c7-4 10-10 10-14"/><path d="M8 18l10 14"/>',
  '<path d="M14 9c-5 5-4 13 1 15M26 9c5 5 4 13-1 15"/><path d="M15 24c0 6 2 8 5 8s5-2 5-8c0-3-2-5-5-5s-5 2-5 5Z"/><path d="M18 32l2 4 2-4"/>',
  '<path d="M5 17l5-4 5 4 5-4 5 4 5-4 5 4M5 27l5-4 5 4 5-4 5 4 5-4 5 4"/>',
  '<path d="M7 13c6-6 15-6 21 0-6 6-15 6-21 0Z"/><path d="M28 13l5-4v8Z"/><path d="M33 27c-6-6-15-6-21 0 6 6 15 6 21 0Z"/><path d="M12 27l-5-4v8Z"/><circle class="f" cx="12" cy="12" r="1.2"/><circle class="f" cx="28" cy="26" r="1.2"/>',
];

const PANE = ['#a3172f', '#1ba7a8', '#2546b0', '#b47d12', '#0f7c63', '#6e1f5a'];

/** A single pane of jewel glass bearing the month's sign (month 1 = Farvardin). */
export function MonthPane({ month }: { month: number }) {
  return (
    <span
      className="lead glass"
      style={{ '--c': PANE[(month - 1) % 6] } as React.CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" dangerouslySetInnerHTML={{ __html: ZODIAC[month - 1] ?? '' }} />
    </span>
  );
}
