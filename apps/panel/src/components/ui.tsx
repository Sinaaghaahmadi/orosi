import type { ReactNode } from 'react';
import { faDigits, STATUS_FA, toman } from '@/lib/format';
import { Mark, WaxSeal, type WaxColor } from './Emblem';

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

export function Seal({ text, label, color }: { text: string; label?: string; color?: WaxColor }) {
  return (
    <div className={`seal ${label ? 'big' : ''}`}>
      <WaxSeal color={color} label={label} />
      <span>{text}</span>
    </div>
  );
}

export function Row({ lead, title, sub, trailing, onClick }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; trailing?: ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className="row" onClick={onClick} type={onClick ? 'button' : undefined}>
      {lead}
      <div className="grow"><span className="t">{title}</span>{sub ? <small>{sub}</small> : null}</div>
      {trailing ? <div className="trail">{trailing}</div> : null}
    </Tag>
  );
}

export function Skeleton({ h = 72, n = 1 }: { h?: number; n?: number }) {
  return <>{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ height: h }} aria-hidden="true" />)}</>;
}

export function Empty({ text }: { text: string }) {
  return <div className="empty"><Mark /><p>{text}</p></div>;
}

export function ErrorNote({ message }: { message: string }) {
  return <div className="banner crit" role="alert">{message}</div>;
}

export function Pips({ required, received }: { required: number; received: number }) {
  return <span className="pips" aria-hidden="true">{Array.from({ length: required }, (_, i) => <i key={i} className={i < received ? 'f' : ''}>{i < received ? <WaxSeal color={(['ruby', 'emerald', 'lapis'] as const)[i % 3]} /> : null}</i>)}</span>;
}

export const n = faDigits;
