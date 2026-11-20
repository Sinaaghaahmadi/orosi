import { useLocale, useTranslations } from 'next-intl';
import { TOWERS, faDigits } from '@/data/towers';

/** Seventeen towers as a skyline of floor lines, tallest first. Pure SVG, server-rendered. */
export function Skyline() {
  const t = useTranslations('bd');
  const locale = useLocale() as 'fa' | 'en';
  const W = 1200, H = 260, base = H - 24, gap = 5.4;
  const list = [...TOWERS].sort((a, b) => (b.fl ?? 0) - (a.fl ?? 0));
  const slot = W / list.length;
  const n = (v: number) => (locale === 'en' ? String(v) : faDigits(v));
  return (
    <div className="skywrap r">
      <svg className="skyline" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('skyAria')}>
        {list.map((tw, i) => {
          const cx = slot * i + slot / 2, w = Math.min(46, slot * 0.6);
          return (
            <g key={tw.en} className="t" role="img" aria-label={`${tw[locale]}${tw.fl ? ` · ${n(tw.fl)} ${t('floors')}` : ''}`}>
              {tw.fl ? (
                <>
                  {Array.from({ length: tw.fl }, (_, k) => { const y = base - k * gap; const wid = k % 4 === 0 ? w : w * 0.72; return <line key={k} x1={(cx - wid / 2).toFixed(1)} x2={(cx + wid / 2).toFixed(1)} y1={y.toFixed(1)} y2={y.toFixed(1)} stroke="currentColor" strokeWidth="1.2" />; })}
                  <line x1={cx} x2={cx} y1={(base - tw.fl * gap).toFixed(1)} y2={(base - tw.fl * gap - 12).toFixed(1)} stroke="currentColor" strokeWidth="1" />
                </>
              ) : (
                <rect x={(cx - w * 0.3).toFixed(1)} y={base - 60} width={(w * 0.6).toFixed(1)} height="60" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
              )}
              <text x={cx} y={H - 6} textAnchor="middle">{tw.fl ? n(tw.fl) : '—'}</text>
            </g>
          );
        })}
        <line x1="0" x2={W} y1={base + 2} y2={base + 2} stroke="currentColor" strokeWidth="2" />
      </svg>
    </div>
  );
}
