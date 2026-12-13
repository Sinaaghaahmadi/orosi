'use client';
import Link from 'next/link';
import type { RequestStatus, ServiceRequest } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { categoryFa, dueIn, KIND_FA, PRIORITY_FA, REQ_STATUS, STEPS } from '@/lib/requests';

export function ReqStatus({ status }: { status: RequestStatus }) {
  const s = REQ_STATUS[status];
  return <span className={`chip ${s.tone}`}>{s.label}</span>;
}

/** One request in a list: what, where, how urgent, and whether it is late. */
export function RequestRow({ r, href }: { r: ServiceRequest; href: string }) {
  const where = r.scope === 'COMMON' ? r.location : r.unit ? `واحد ${faDigits(r.unit.number)}` : 'واحد';
  const p = PRIORITY_FA[r.priority];
  return (
    <Link href={href} className="row req">
      <span className={`req-k ${r.kind.toLowerCase()}`} aria-hidden="true">{KIND_FA[r.kind].slice(0, 1)}</span>
      <div className="grow">
        <span className="t">{r.title}</span>
        <small>
          #{faDigits(r.number)} · {categoryFa(r.kind, r.category).fa} · {where}
          {r.followers > 0 ? ` · ${faDigits(r.followers + 1)} واحد گزارش داده‌اند` : ''}
        </small>
      </div>
      <div className="trail">
        <ReqStatus status={r.status} />
        {r.overdue ? <small className="late">{dueIn(r.dueAt)}</small> : r.status === 'RECEIVED' || r.status === 'REVIEWING' || r.status === 'ASSIGNED' ? <small className={`pri ${p.tone}`}>{p.label}</small> : <small>{jalaliDate(r.doneAt ?? r.createdAt)}</small>}
      </div>
    </Link>
  );
}

/** The path a request walks, with where it is now. A canceled request shows its own end. */
export function Steps({ status }: { status: RequestStatus }) {
  if (status === 'CANCELED') return <div className="steps"><span className="on end">لغو شد</span></div>;
  const at = STEPS.indexOf(status);
  return (
    <ol className="steps" aria-label="مسیر درخواست">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? 'past' : i === at ? 'on' : undefined} aria-current={i === at ? 'step' : undefined}>
          <i />
          <span>{REQ_STATUS[s].label}</span>
        </li>
      ))}
    </ol>
  );
}

export function Stars({ value, onPick }: { value: number; onPick?: (n: number) => void }) {
  return (
    <span className="stars" role={onPick ? 'radiogroup' : 'img'} aria-label={onPick ? 'امتیاز' : `${faDigits(value)} از ۵`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onPick ? (
          <button key={n} type="button" role="radio" aria-checked={n === value} aria-label={`${faDigits(n)} از ۵`} className={n <= value ? 'f' : ''} onClick={() => onPick(n)}>
            ◆
          </button>
        ) : (
          <i key={n} className={n <= value ? 'f' : ''}>◆</i>
        ),
      )}
    </span>
  );
}
