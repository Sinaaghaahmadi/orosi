'use client';
import { useEffect, useRef } from 'react';

const N = 5, PAD = 36, STEP = (320 - 2 * PAD) / (N - 1);

function build() {
  const order: { x1: number; y1: number; x2: number; y2: number; k: number }[] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (c < N - 1) order.push({ x1: PAD + c * STEP, y1: PAD + r * STEP, x2: PAD + (c + 1) * STEP, y2: PAD + r * STEP, k: r + c });
    if (r < N - 1) order.push({ x1: PAD + c * STEP, y1: PAD + r * STEP, x2: PAD + c * STEP, y2: PAD + (r + 1) * STEP, k: r + c + 0.5 });
  }
  order.sort((a, b) => a.k - b.k);
  const knots: { x: number; y: number; k: number }[] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) knots.push({ x: PAD + c * STEP, y: PAD + r * STEP, k: r + c });
  return { order, knots };
}
const { order: LINES, knots: KNOTS } = build();

/** Joinery without nails: the lattice assembles line by line as the section scrolls into view; the centre pane lights last. */
export function Knots({ label }: { label: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current!;
    const section = svg.closest('section')!;
    const lines = Array.from(svg.querySelectorAll<SVGLineElement>('line'));
    const rects = Array.from(svg.querySelectorAll<SVGRectElement>('rect.knot'));
    const pane = svg.querySelector<SVGRectElement>('#knotPane')!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const apply = (p: number) => {
      const n = lines.length;
      lines.forEach((l, i) => { const local = Math.max(0, Math.min(1, p * n - i + 1)); l.setAttribute('stroke-dashoffset', (STEP * (1 - local)).toFixed(1)); });
      rects.forEach((q, i) => { q.style.opacity = p * 9 > KNOTS[i].k ? '1' : '0.18'; });
      pane.style.opacity = p > 0.98 ? '1' : '0';
    };
    let ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const vh = window.innerHeight, kr = section.getBoundingClientRect();
        apply(reduce ? 1 : Math.max(0, Math.min(1, (0.85 * vh - kr.top) / (0.55 * vh + kr.height * 0.2))));
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const cx = PAD + 2 * STEP;
  return (
    <svg className="knots" id="knots" viewBox="0 0 320 320" role="img" aria-label={label} ref={ref}>
      <rect id="knotPane" x={cx - STEP / 2 + 6} y={cx - STEP / 2 + 6} width={STEP - 12} height={STEP - 12} style={{ fill: 'var(--pane)', opacity: 0, transition: 'opacity .6s cubic-bezier(.2,0,0,1)' }} />
      {LINES.map((o, i) => <line key={i} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} strokeDasharray={STEP} strokeDashoffset={STEP} />)}
      {KNOTS.map((k, i) => <rect key={i} className="knot" x={k.x - 5} y={k.y - 5} width="10" height="10" transform={`rotate(45 ${k.x} ${k.y})`} style={{ opacity: 0.18 }} />)}
    </svg>
  );
}
