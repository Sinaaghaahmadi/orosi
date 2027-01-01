'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { faDigits } from '@/lib/format';

/** One document: a photo or a scan (image) or a PDF, served from the API with the session cookie. */
export interface DocItem {
  key: string;
  /** where the file is served; null when only its fingerprint was recorded */
  src: string | null;
  mime: string | null;
  /** what it is: «فاکتور», «رسید واریز», «عکس ۱» … */
  label: string;
  /** a second line: the expense it belongs to, the file name … */
  sub?: string;
}

const isPdf = (m: string | null) => m === 'application/pdf';

/* ---------------------------------------------------------------- PDF rendering (pdf.js, loaded on demand) */

type PdfJs = typeof import('pdfjs-dist');
let pdfjs: Promise<PdfJs> | null = null;
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= import('pdfjs-dist').then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    return m;
  });
  return pdfjs;
}
const docs = new Map<string, ReturnType<PdfJs['getDocument']>['promise']>();
async function openPdf(src: string) {
  const m = await loadPdfJs();
  let d = docs.get(src);
  if (!d) {
    d = m.getDocument({ url: src, withCredentials: true }).promise;
    d.catch(() => docs.delete(src));
    docs.set(src, d);
  }
  return d;
}
/** Draws one page into a canvas at the given CSS width, sharp on dense screens. */
async function drawPage(src: string, n: number, canvas: HTMLCanvasElement, cssWidth: number) {
  const doc = await openPdf(src);
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * dpr });
  // one drawing per canvas at a time: a newer one cancels the older (React may run an effect twice)
  const prev = drawing.get(canvas);
  if (prev) { prev.cancel(); await prev.promise.catch(() => {}); }
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const task = page.render({ canvas, viewport });
  drawing.set(canvas, task);
  try { await task.promise; } finally { if (drawing.get(canvas) === task) drawing.delete(canvas); }
  return doc.numPages;
}
const drawing = new WeakMap<HTMLCanvasElement, { cancel: () => void; promise: Promise<unknown> }>();
const cancelled = (e: unknown) => (e as { name?: string })?.name === 'RenderingCancelledException';

/** A PDF's first page, drawn when the thumbnail scrolls into view. */
function PdfFirstPage({ src, width, onFail }: { src: string; width: number; onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let done = false;
    const io = new IntersectionObserver((es) => {
      if (done || !es.some((e) => e.isIntersecting)) return;
      done = true;
      io.disconnect();
      drawPage(src, 1, c, width).catch((e) => { if (!cancelled(e)) onFail(); });
    }, { rootMargin: '200px' });
    io.observe(c);
    return () => io.disconnect();
  }, [src, width, onFail]);
  return <canvas ref={ref} aria-hidden="true" />;
}

/* ---------------------------------------------------------------- thumbnails */

/**
 * A row of documents as small previews: the photo itself, or the first page of a PDF. A tap opens the viewer.
 * A document whose file was never uploaded shows as a plain paper, not clickable.
 */
export function DocStrip({ items, size = 'md' }: { items: DocItem[]; size?: 'sm' | 'md' }) {
  const [open, setOpen] = useState<number | null>(null);
  const viewable = items.filter((d) => d.src && d.mime);
  if (!items.length) return null;
  return (
    <>
      <div className={`docs ${size}`}>
        {items.map((d) => {
          const i = viewable.indexOf(d);
          return d.src && d.mime ? (
            <button key={d.key} type="button" className="doc" onClick={() => setOpen(i)} aria-label={`دیدن ${d.label}${d.sub ? ' · ' + d.sub : ''}`}>
              <Thumb d={d} size={size} />
              <span className="cap"><b>{d.label}</b>{d.sub ? <small dir="auto">{d.sub}</small> : null}</span>
            </button>
          ) : (
            <div key={d.key} className="doc nofile" title="فقط اثر انگشت این سند ثبت شده و خود فایل بارگذاری نشده است">
              <span className="sheet blank" aria-hidden="true"><i /><i /><i /></span>
              <span className="cap"><b>{d.label}</b><small>فایل بارگذاری نشده</small></span>
            </div>
          );
        })}
      </div>
      {open !== null ? <DocViewer items={viewable} start={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Thumb({ d, size }: { d: DocItem; size: 'sm' | 'md' }) {
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  if (isPdf(d.mime))
    return (
      <span className="sheet pdf">
        {failed ? <span className="blank" aria-hidden="true"><i /><i /><i /></span> : <PdfFirstPage src={d.src!} width={size === 'sm' ? 72 : 104} onFail={fail} />}
        <em>PDF</em>
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="sheet"><img src={d.src!} alt="" loading="lazy" onError={fail} />{failed ? <em>!</em> : null}</span>;
}

/* ---------------------------------------------------------------- the viewer */

/** Full-screen viewer: one document at a time, arrows between them, Escape or × to close. */
export function DocViewer({ items, start, onClose }: { items: DocItem[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const d = items[i];
  const go = useCallback((step: number) => { setZoom(false); setI((x) => (x + step + items.length) % items.length); }, [items.length]);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const modal = dialog.current;
    modal?.showModal();
    closeRef.current?.focus();
    return () => { modal?.close(); document.body.style.overflow = overflow; back?.focus(); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {

      // right-to-left: the next document is to the left
      if (e.key === 'ArrowLeft' && items.length > 1) go(1);
      else if (e.key === 'ArrowRight' && items.length > 1) go(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [go, items.length, onClose]);

  // swipe between documents on a phone
  const touch = useRef<number | null>(null);
  // zooming in starts from the middle of the picture, not from one edge
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stage.current;
    if (!el || !zoom) return;
    const img = el.querySelector('img');
    const center = () => { el.scrollTop = (el.scrollHeight - el.clientHeight) / 2; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2 * (getComputedStyle(el).direction === 'rtl' ? -1 : 1); };
    if (img?.complete) center(); else img?.addEventListener('load', center, { once: true });
  }, [zoom, i]);

  if (!d?.src) return null;
  return createPortal(
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); onClose(); }} className="viewer" aria-modal="true" aria-label={d.label} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <header>
        <button ref={closeRef} type="button" className="vx" onClick={onClose} aria-label="بستن">×</button>
        <div className="vt" aria-live="polite"><b>{d.label}</b>{d.sub ? <small dir="auto">{d.sub}</small> : null}</div>
        {items.length > 1 ? <span className="vn">{faDigits(i + 1)} از {faDigits(items.length)}</span> : null}
      </header>
      <div
        ref={stage}
        tabIndex={0}
        className={`stage${zoom ? ' zoom' : ''}`}
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (touch.current === null || zoom || items.length < 2) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 60) go(dx > 0 ? 1 : -1);
        }}
      >
        {isPdf(d.mime) ? <PdfPages key={d.src} src={d.src} /> : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={d.src} src={d.src} alt={d.label} onClick={() => setZoom((z) => !z)} title={zoom ? 'کوچک کردن' : 'بزرگ‌تر'} />
        )}
      </div>
      <div className="viewerControls">
        {items.length > 1 && <button type="button" className="vnav prev" onClick={() => go(-1)}>سند قبلی</button>}
        {!isPdf(d.mime) && <button type="button" className="vnav" aria-pressed={zoom} onClick={() => setZoom(z => !z)}>{zoom ? 'کوچک کردن' : 'بزرگ کردن'}</button>}
        {items.length > 1 && <button type="button" className="vnav next" onClick={() => go(1)}>سند بعدی</button>}
      </div>
      <footer>
        <a href={d.src} target="_blank" rel="noreferrer">باز کردن در برگهٔ تازه</a>
        <a href={d.src} download>دانلود</a>
      </footer>
    </dialog>,
    document.body,
  );
}

/** Every page of a PDF, one under the other, at the width of the viewer. */
function PdfPages({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(1);
  const [state, setState] = useState<'loading' | 'ok' | 'fail'>('loading');
  const width = () => Math.min(box.current?.clientWidth ?? 600, 900);
  useEffect(() => {
    const c = box.current?.querySelector('canvas');
    if (!c) return;
    let live = true;
    drawPage(src, 1, c, width()).then((n) => { if (live) { setPages(n); setState('ok'); } }).catch((e) => { if (live && !cancelled(e)) setState('fail'); });
    return () => { live = false; };
  }, [src]);
  // the rest of the pages, once their canvases exist
  useEffect(() => {
    if (state !== 'ok' || pages < 2) return;
    let live = true;
    const cs = box.current?.querySelectorAll('canvas');
    (async () => { for (let p = 2; p <= pages && live && cs; p++) await drawPage(src, p, cs[p - 1], width()); })().catch(() => {});
    return () => { live = false; };
  }, [src, pages, state]);
  return (
    <div className="pages" ref={box}>
      {state === 'loading' ? <span className="vload">در حال باز کردن سند…</span> : null}
      {state === 'fail' ? <span className="vload">این PDF اینجا باز نشد. از «باز کردن در برگهٔ تازه» استفاده کنید.</span> : null}
      {Array.from({ length: pages }, (_, k) => <canvas key={k} aria-label={`صفحهٔ ${faDigits(k + 1)}`} />)}
    </div>
  );
}
