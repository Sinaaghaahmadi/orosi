import type { ReactNode } from 'react';

/** The orosi mark. Uses the symbol in <Defs>. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 52"
      style={{ color: 'var(--gold)' }}
      aria-hidden="true"
    >
      <use href="#mark" />
    </svg>
  );
}

/** Symbols and gradients shared by every drawing on a page. */
export function Defs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <symbol id="mark" viewBox="0 0 40 52">
          <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
            <path d="M4 21C4 11 13 6 20 2 27 6 36 11 36 21V50H4Z" />
            <path d="M4 21H36M4 36H36M20 21V50M20 21 9 11M20 21 20 4M20 21 31 11" />
            <path d="M20 39 24 43 20 47 16 43Z" fill="currentColor" />
          </g>
        </symbol>
        <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".22" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".25" />
        </linearGradient>
        <linearGradient id="wood" x1="0" x2="1">
          <stop offset="0" stopColor="#2a160d" />
          <stop offset=".5" stopColor="#4a2814" />
          <stop offset="1" stopColor="#22120a" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** A drawing from src/art, as inline SVG. */
export function Art({
  svg,
  viewBox,
  label,
  ...rest
}: { svg: string; viewBox: string; label?: string } & Omit<
  React.SVGProps<SVGSVGElement>,
  'dangerouslySetInnerHTML'
>) {
  return (
    <svg
      viewBox={viewBox}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      {...rest}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return (
    <div className="kicker">
      <Mark />
      {children}
    </div>
  );
}
