'use client';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Link } from '@/i18n/navigation';
import { Medallion } from './Medallion';

const GLASS = [
  { c: '227,180,92', x: 0.34, y: 0.4, w: 0.3, h: 0.22, r: -0.18, a: 0.16, s: 0.6 },
  { c: '227,180,92', x: 0.62, y: 0.34, w: 0.22, h: 0.16, r: 0.25, a: 0.12, s: 0.8 },
  { c: '208,151,47', x: 0.5, y: 0.6, w: 0.26, h: 0.14, r: 0.05, a: 0.1, s: 0.5 },
  { c: '157,179,242', x: 0.22, y: 0.66, w: 0.16, h: 0.12, r: 0.3, a: 0.09, s: 0.7 },
  { c: '227,180,92', x: 0.78, y: 0.62, w: 0.18, h: 0.12, r: -0.3, a: 0.08, s: 0.9 },
];

/** The dark room: stained-glass light moving on a lattice floor, the medallion signature, the sash cue. */
export function Hero() {
  const t = useTranslations('hero');
  const tc = useTranslations('cta');
  const heroRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const hero = heroRef.current!;
    const inner = innerRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lightC = document.createElement('canvas');
    const lctx = lightC.getContext('2d')!;
    const latC = document.createElement('canvas');
    const latx = latC.getContext('2d')!;
    let DPR = 1, lightP = 0, px = 0.5, py = 0.42, tx = 0.5, ty = 0.42, hasPointer = false, raf = 0, alive = true;
    const t0 = performance.now();

    const drawLattice = () => {
      const T = 96 * DPR, c = latx, W = latC.width, H = latC.height;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.strokeStyle = '#121210'; c.lineWidth = 2.2 * DPR; c.lineCap = 'round';
      const cols = Math.ceil(W / T) + 1, rows = Math.ceil(H / T) + 1, ox = (W - cols * T) / 2, oy = (H - rows * T) / 2;
      c.beginPath();
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const x = ox + i * T, y = oy + j * T, h = T / 2, s = T * 0.33;
        c.moveTo(x + h, y); c.lineTo(x + T, y + h); c.lineTo(x + h, y + T); c.lineTo(x, y + h); c.closePath();
        c.moveTo(x + h - s, y + h - s); c.lineTo(x + h + s, y + h - s); c.lineTo(x + h + s, y + h + s); c.lineTo(x + h - s, y + h + s); c.closePath();
      }
      c.stroke(); c.strokeStyle = '#2A2824'; c.lineWidth = 1 * DPR; c.stroke();
    };
    const heroVisible = () => window.scrollY < hero.offsetHeight + 40;
    const frame = (now: number) => {
      raf = 0;
      if (!alive) return;
      const W = canvas.width, H = canvas.height, lw = lightC.width, lh = lightC.height, tt = reduce ? 0 : (now - t0) / 1000;
      // a zero-size hero (hidden tab or pane, before layout) has nothing to draw; drawImage would throw
      if (!W || !H || !lw || !lh) return;
      px += (tx - px) * 0.04; py += (ty - py) * 0.04;
      const gain = 0.55 + 0.45 * lightP + (hasPointer ? 0.1 : 0);
      lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, lw, lh);
      try { lctx.filter = 'blur(10px)'; } catch { /* unsupported */ }
      GLASS.forEach((g, i) => {
        const dx = (px - 0.5) * 0.35, dy = (py - 0.42) * 0.35;
        const cx = (g.x + dx + 0.03 * Math.sin(tt * 0.13 * g.s + i)) * lw, cy = (g.y + dy + 0.02 * Math.cos(tt * 0.11 * g.s + i * 2)) * lh;
        lctx.save(); lctx.translate(cx, cy); lctx.rotate(g.r + 0.04 * Math.sin(tt * 0.07 + i));
        lctx.fillStyle = `rgba(${g.c},${(g.a * gain).toFixed(3)})`;
        lctx.fillRect(-g.w * lw / 2, -g.h * lh / 2, g.w * lw, g.h * lh); lctx.restore();
      });
      try { lctx.filter = 'none'; } catch { /* unsupported */ }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.imageSmoothingEnabled = true;
      ctx.drawImage(lightC, 0, 0, lw, lh, 0, 0, W, H); ctx.drawImage(latC, 0, 0);
      if (!reduce && heroVisible()) raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const size = () => {
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.floor(hero.clientWidth * DPR), H = Math.floor(hero.clientHeight * DPR);
      canvas.width = latC.width = W; canvas.height = latC.height = H; lightC.width = Math.ceil(W / 5); lightC.height = Math.ceil(H / 5);
      drawLattice(); frame(performance.now());
    };
    let ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const p = Math.max(0, Math.min(1, window.scrollY / (hero.offsetHeight * 0.9)));
        lightP = p;
        if (!reduce) { inner.style.opacity = String(Math.max(0, 1 - p * 1.4)); inner.style.transform = `translateY(${-p * 48}px) scale(${1 - p * 0.03})`; }
        if (p > 0.03) hero.classList.add('done');
        if (heroVisible()) kick();
      });
    };
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'touch') return; const r = hero.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width; ty = (e.clientY - r.top) / r.height; hasPointer = true; };
    const onLeave = () => { tx = 0.5; ty = 0.42; hasPointer = false; };
    const onClick = () => hero.classList.add('done');
    hero.addEventListener('pointermove', onMove); hero.addEventListener('pointerleave', onLeave); hero.addEventListener('click', onClick);
    window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', size);
    size(); onScroll();
    return () => {
      alive = false; if (raf) cancelAnimationFrame(raf);
      hero.removeEventListener('pointermove', onMove); hero.removeEventListener('pointerleave', onLeave); hero.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', size);
    };
  }, []);

  return (
    <section className="hero" id="top" aria-label={t('aria')} ref={heroRef}>
      <canvas id="room" aria-hidden="true" ref={canvasRef} />
      <div className="inner" id="heroInner" ref={innerRef}>
        <p className="overline">{t('eyebrow')}</p>
        <Medallion className="med" signature label={t('medAria')} />
        <div className="sig"><h1 className="wordmark"><span className="fa">اُرُسی</span><span className="en" lang="en">Orosi</span></h1></div>
        <p className="tag sig">{t('tag')}</p>
        <p className="sub">{t('sub')}</p>
        <div className="acts"><Link className="btn" href="/#talk">{tc('talk')}</Link><Link className="btn ghost" href="/month">{tc('month')}</Link></div>
      </div>
      <div className="cue" aria-hidden="true"><i /><span>{t('cue')}</span></div>
    </section>
  );
}
