/** The Orosi medallion: circle, 3×3 lattice, one lit pane. Never mirrored, never recoloured. */
export function Medallion({ className = '', signature = false, label, paneClass = 'm-pane' }: { className?: string; signature?: boolean; label?: string; paneClass?: string }) {
  const clip = signature ? 'mclip-sig' : 'mclip';
  return (
    <svg className={`${className} ${signature ? 'sigmed' : ''}`.trim()} viewBox="-21 -21 42 42" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <defs><clipPath id={clip}><circle r="18" /></clipPath></defs>
      <circle className="m-ring" r="19" fill="none" stroke="currentColor" strokeWidth="2" />
      <g clipPath={`url(#${clip})`}>
        <rect className={paneClass} x="-6" y="-6" width="12" height="12" />
        <g className="m-lines" stroke="currentColor" strokeWidth="1.5" fill="none">
          <line x1="-6" y1="-18" x2="-6" y2="18" /><line x1="6" y1="-18" x2="6" y2="18" /><line x1="-18" y1="-6" x2="18" y2="-6" /><line x1="-18" y1="6" x2="18" y2="6" />
        </g>
        <g className="m-knots" fill="currentColor">
          <rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 -6) rotate(45)" />
          <rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 -6) rotate(45)" />
          <rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 6) rotate(45)" />
          <rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 6) rotate(45)" />
        </g>
      </g>
    </svg>
  );
}

/** Reduced medallion (≤24px): ring + pane only. */
export function MedallionMini({ className = 'mini' }: { className?: string }) {
  return (
    <svg className={className} viewBox="-21 -21 42 42" aria-hidden="true">
      <circle r="18.5" fill="none" stroke="currentColor" strokeWidth="3" />
      <rect x="-6" y="-6" width="12" height="12" fill="currentColor" />
    </svg>
  );
}

/** Ink medallion for plaques/seals (pane filled with currentColor). */
export function MedallionInk({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="-21 -21 42 42" aria-hidden="true">
      <circle r="19" fill="none" stroke="currentColor" strokeWidth="2" />
      <g stroke="currentColor" strokeWidth="1.5" fill="none"><line x1="-6" y1="-17" x2="-6" y2="17" /><line x1="6" y1="-17" x2="6" y2="17" /><line x1="-17" y1="-6" x2="17" y2="-6" /><line x1="-17" y1="6" x2="17" y2="6" /></g>
      <rect x="-6" y="-6" width="12" height="12" fill="currentColor" />
    </svg>
  );
}
