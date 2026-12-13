'use client';
import { Amount, Row } from '@/components/ui';
import type { Contract } from '@/lib/api';
import { CATEGORY, CYCLE, KIND, leftFa, STATUS } from '@/lib/contracts';
import { jalaliDate } from '@/lib/format';

export const YMD: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };

export function ContractRow({ c, onClick }: { c: Contract; onClick: () => void }) {
  const st = STATUS[c.status];
  const settled = c.status === 'RENEWED' || c.status === 'ENDED';
  return (
    <Row
      onClick={onClick}
      title={c.title}
      sub={<>{KIND[c.kind]} · {CATEGORY[c.category] ?? c.category}{c.vendor ? ` · ${c.vendor}` : ''}<br />{settled ? '' : `${leftFa(c.daysLeft)} · `}تا {jalaliDate(c.endsOn, YMD)}</>}
      trailing={<>{c.amountRial ? <Amount rial={c.amountRial} size="table" unit={c.cycle ? `تومان ${CYCLE[c.cycle]}` : 'تومان'} /> : null}<span className={`chip ${st.tone}`}>{st.label}</span></>}
    />
  );
}

