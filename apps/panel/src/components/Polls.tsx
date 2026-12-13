'use client';
import Link from 'next/link';
import type { Poll } from '@/lib/api';
import { faDigits, pctFa } from '@/lib/format';
import { ago } from '@/lib/lobby';

export const pollAudienceFa = (p: Poll) => `${p.voters === 'OWNERS' ? 'مالکان' : 'ساکنان'}${'blocks' in p.audience ? ` بلوک ${p.audience.blocks.join('، ')}` : 'units' in p.audience ? ` ${faDigits(p.audience.units.length)} واحد` : ''}`;

export function closesFa(p: Poll) {
  if (!p.open) return `بسته شد ${ago(p.closedAt ?? p.closesAt)}`;
  return `تا ${new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(new Date(p.closesAt))}`;
}

export function PollRow({ p }: { p: Poll }) {
  const pending = p.can.vote;
  return (
    <Link href={`/polls/${p.id}`} className="row req">
      <span className={`req-k nt poll ${p.open ? '' : 'done'}`} aria-hidden="true">رأ</span>
      <div className="grow">
        <span className="t">{p.title}</span>
        <small>{pollAudienceFa(p)} · {closesFa(p)}</small>
        <small className="when">{faDigits(p.votedUnits)} از {faDigits(p.eligibleUnits)} واحد رأی داده‌اند</small>
      </div>
      <div className="trail">{pending ? <span className="chip warn">منتظر رأی شما</span> : p.open ? <span className="chip info">باز</span> : <span className="chip neutral">بسته</span>}</div>
    </Link>
  );
}

/** Bars for each option; the leading one in gold, the voter's own choice marked. */
export function PollBars({ p, mineChoice }: { p: Poll; mineChoice: number | null }) {
  if (!p.tally) return null;
  const t = p.tally;
  return (
    <div className="bars">
      {p.options.map((o, i) => (
        <div key={i} className={`bar ${t.leader === i ? 'lead' : ''}`}>
          <div className="bl"><span>{o}{mineChoice === i ? <em> · رأی شما</em> : null}</span><b><bdi>{pctFa(t.options[i].pct)}٪</bdi></b></div>
          <div className="bt" aria-hidden="true"><i style={{ inlineSize: `${t.options[i].pct}%` }} /></div>
          <small>{faDigits(t.options[i].votes)} واحد{p.weight === 'AREA' ? ` · ${faDigits(Math.round(t.options[i].weight))} متر` : ''}</small>
        </div>
      ))}
    </div>
  );
}
