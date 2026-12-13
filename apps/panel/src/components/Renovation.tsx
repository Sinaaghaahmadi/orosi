'use client';
import { Row } from '@/components/ui';
import type { Permit } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { PHASE, spanFa } from '@/lib/renovation';

export function PermitRow({ p, onClick, showUnit = true }: { p: Permit; onClick: () => void; showUnit?: boolean }) {
  const st = PHASE[p.phase];
  return (
    <Row
      onClick={onClick}
      title={<>{showUnit ? `واحد ${faDigits(p.unit.number)} · ` : ''}{p.scopeFa.join('، ')}</>}
      sub={<>{spanFa(p)}{p.contractor ? <><br />پیمانکار: {p.contractor}{p.crew ? ` · ${faDigits(p.crew)} نفر` : ''}</> : null}</>}
      trailing={<span className={`chip ${p.workingNow ? 'ok' : st.tone}`}>{p.workingNow ? 'الان کار می‌کنند' : st.label}</span>}
    />
  );
}
