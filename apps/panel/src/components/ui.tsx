import type { ReactNode } from 'react';
import { faDigits, STATUS_FA, toman } from '@/lib/format';

/** Amount: the only way money is shown. Unit always visible, never ellipsized, never a JS number. */
export function Amount({ rial, size = 'body', unit = 'تومان' }: { rial: string; size?: 'hero' | 'title' | 'body' | 'table'; unit?: string }) {
  return (
    <span className={`amount ${size}`}>
      <bdi dir="ltr" className="num">{toman(rial)}</bdi>&nbsp;<span className="unit">{unit}</span>
    </span>
  );
}

export function StatusChip({ status }: { status: string }) {
  const s = STATUS_FA[status] ?? { label: status, tone: 'neutral' as const };
  return <span className={`chip ${s.tone}`}>{s.label}</span>;
}

export function Card({ children, className = '', ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`card ${className}`} {...rest}>{children}</div>;
}

export function Eyebrow({ brand, children }: { brand?: string; children: ReactNode }) {
  return <p className="eyebrow">{brand ? <><b>{brand}</b><i /></> : null}<span>{children}</span></p>;
}

export function Seal({ text }: { text: string }) {
  return (
    <div className="seal">
      <svg viewBox="-21 -21 42 42" aria-hidden="true"><circle r="19" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="-6" y="-6" width="12" height="12" fill="currentColor" /></svg>
      <span>{text}</span>
    </div>
  );
}

export function Row({ title, sub, trailing, onClick }: { title: ReactNode; sub?: ReactNode; trailing?: ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className="row" onClick={onClick} type={onClick ? 'button' : undefined}>
      <div className="grow"><span className="t">{title}</span>{sub ? <small>{sub}</small> : null}</div>
      {trailing ? <div className="trail">{trailing}</div> : null}
    </Tag>
  );
}

export function Skeleton({ h = 72, n = 1 }: { h?: number; n?: number }) {
  return <>{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ height: h }} aria-hidden="true" />)}</>;
}

export function Empty({ text }: { text: string }) {
  return <div className="empty"><svg viewBox="-21 -21 42 42" aria-hidden="true"><circle r="18.5" fill="none" stroke="currentColor" strokeWidth="2" /><g stroke="currentColor" strokeWidth="1.2" fill="none"><line x1="-6" y1="-17" x2="-6" y2="17" /><line x1="6" y1="-17" x2="6" y2="17" /><line x1="-17" y1="-6" x2="17" y2="-6" /><line x1="-17" y1="6" x2="17" y2="6" /></g></svg><p>{text}</p></div>;
}

export function ErrorNote({ message }: { message: string }) {
  return <div className="banner crit" role="alert">{message}</div>;
}

export function Pips({ required, received }: { required: number; received: number }) {
  return <span className="pips" aria-hidden="true">{Array.from({ length: required }, (_, i) => <i key={i} className={i < received ? 'f' : ''} />)}</span>;
}

export const n = faDigits;
