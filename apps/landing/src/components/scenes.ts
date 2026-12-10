export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Progress of p between a and b, from 0 to 1. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

export type Scene = (el: HTMLElement, p: number) => void;

/**
 * Scroll engine: gives every [data-scene] its progress (0 to 1) once per frame, and fills the reading bar.
 * With reduced motion every scene simply rests at 1. Returns the cleanup.
 */
export function runScenes(
  scene: Scene,
  progress: (el: HTMLElement, r: DOMRect, vh: number) => number,
): () => void {
  const els = [...document.querySelectorAll<HTMLElement>('[data-scene]')];
  const bar = document.getElementById('bar');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0,
    first = true;
  const tick = () => {
    raf = 0;
    const vh = innerHeight;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (first || (r.bottom > -vh && r.top < vh * 2))
        scene(el, reduce ? 1 : clamp(progress(el, r, vh)));
    }
    first = false;
    bar?.style.setProperty(
      '--sp',
      String(clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - vh))),
    );
  };
  const ask = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  tick();
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  return () => {
    cancelAnimationFrame(raf);
    removeEventListener('scroll', ask);
    removeEventListener('resize', ask);
  };
}
