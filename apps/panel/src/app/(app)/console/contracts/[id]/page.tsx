'use client';
import { DocStrip } from '@/components/Docs';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { YMD } from '@/components/Contracts';
import { JalaliDate } from '@/components/JalaliDate';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, ErrorNote, Eyebrow, Skeleton } from '@/components/ui';
import { api, apiUrl, type Contract } from '@/lib/api';
import { CATEGORY, CYCLE, KIND, leftFa, STATUS } from '@/lib/contracts';
import { faDigits, jalaliDate, toman } from '@/lib/format';
import { tomanToRial } from '@/lib/input';
import { jalaliParts } from '@/lib/jalali';
import { useSession } from '@/lib/session';

/** CT-03 One contract: where it stands, its terms and scan, renew it or end it. */
export default function ContractPage() {
  return <StaffGate roles={['MANAGER', 'ACCOUNTANT', 'BOARD']} title="قرارداد" back="/console/contracts"><ContractView /></StaffGate>;
}

function ContractView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { buildingId, roles } = useSession();
  const manager = roles.includes('MANAGER') || roles.includes('ADMIN');
  const [c, setC] = useState<Contract | null>(null);
  const [years] = useState(() => { const y = jalaliParts(new Date())[0]; return [y, y + 1, y + 2, y + 3, y + 4, y + 5]; });
  const [mode, setMode] = useState<'renew' | 'end' | null>(null);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (buildingId) api<Contract>(`/buildings/${buildingId}/contracts/${id}`).then(setC).catch((e) => setError(e.message));
  }, [buildingId, id]);

  if (!c) return <><TopBar title="قرارداد" back="/console/contracts" /><main className="screen financeDesk">{error ? <ErrorNote message={error} /> : <Skeleton h={180} />}</main></>;

  const st = STATUS[c.status];
  const open = c.status !== 'RENEWED' && c.status !== 'ENDED';
  const amountRial = amount ? tomanToRial(amount) : null;
  const renew = () => {
    if (!endsOn) return;
    setBusy(true); setError(null);
    api<Contract>(`/buildings/${buildingId}/contracts/${c.id}/renew`, { json: { endsOn, ...(amountRial ? { amountRial } : {}) } })
      .then((n) => router.replace(`/console/contracts/${n.id}`))
      .catch((e) => { setError(e.message); setBusy(false); });
  };
  const end = () => {
    setBusy(true); setError(null);
    api<Contract>(`/buildings/${buildingId}/contracts/${c.id}/end`, { json: { reason: reason.trim() } })
      .then((n) => { setC(n); setMode(null); setBusy(false); })
      .catch((e) => { setError(e.message); setBusy(false); });
  };

  return (
    <>
      <TopBar title={`${KIND[c.kind]} ${faDigits(c.number)}`} back="/console/contracts" />
      <main className="screen financeDesk">
        {error ? <ErrorNote message={error} /> : null}
        <Card className="royal">
          <Eyebrow brand={CATEGORY[c.category] ?? c.category}>{KIND[c.kind]}</Eyebrow>
          <b className="poll-q">{c.title}</b>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`chip ${st.tone}`}>{st.label}</span>
            {open ? <span className="lbl">{leftFa(c.daysLeft)}</span> : null}
          </div>
          {c.status === 'ENDED' && c.endedReason ? <span className="lbl">دلیل پایان: {c.endedReason}</span> : null}
          {c.renewedBy ? <Link className="lbl" href={`/console/contracts/${c.renewedBy.id}`}>دورهٔ تازه: شمارهٔ {faDigits(c.renewedBy.number)} ←</Link> : null}
          {c.renews ? <Link className="lbl" href={`/console/contracts/${c.renews.id}`}>تمدیدِ شمارهٔ {faDigits(c.renews.number)}</Link> : null}
        </Card>

        <Card>
          <dl className="kv">
            {c.vendor ? <><dt>{c.kind === 'SERVICE' ? 'پیمانکار' : c.kind === 'INSURANCE' ? 'بیمه‌گر' : 'صادرکننده'}</dt><dd>{c.vendor}</dd></> : null}
            {c.vendorPhone ? <><dt>تلفن</dt><dd><a href={`tel:${c.vendorPhone}`} dir="ltr">{faDigits(c.vendorPhone)}</a></dd></> : null}
            {c.startsOn ? <><dt>شروع</dt><dd>{jalaliDate(c.startsOn, YMD)}</dd></> : null}
            <dt>پایان</dt><dd>{jalaliDate(c.endsOn, YMD)}</dd>
            {c.amountRial ? <><dt>مبلغ</dt><dd><Amount rial={c.amountRial} size="table" unit={c.cycle ? `تومان ${CYCLE[c.cycle]}` : 'تومان'} /></dd></> : null}
            {c.noticeDays ? <><dt>یادآوری</dt><dd>{faDigits(c.noticeDays)} روز پیش از پایان{c.warnedAt ? ` · فرستاده شد ${jalaliDate(c.warnedAt)}` : ''}</dd></> : null}
          </dl>
          {c.note ? <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{c.note}</p> : null}
          {c.hasDoc ? <DocStrip items={[{ key: 'doc', src: apiUrl(`/buildings/${buildingId}/contracts/${c.id}/doc`), mime: c.docMime ?? 'application/pdf', label: c.kind === 'LICENSE' ? 'سند پروانه' : c.kind === 'INSURANCE' ? 'بیمه‌نامه' : 'سند قرارداد', sub: c.title }]} /> : null}
        </Card>

        {manager && open ? (
          mode === 'renew' ? (
            <Card className="form">
              <span className="lbl cardh">تمدید</span>
              <JalaliDate id="ne" label="پایان دورهٔ تازه" value={endsOn} onChange={setEndsOn} years={years} />
              <div className="field num"><label htmlFor="na">مبلغ تازه (تومان، خالی یعنی همان {c.amountRial ? toman(c.amountRial) : 'قبلی'})</label><input id="na" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
              <span className="lbl">پیمانکار، تلفن، دورهٔ پرداخت و یادآوری از دورهٔ فعلی برداشته می‌شود. سند تازه را بعد از ثبت اضافه کنید.</span>
              <div className="grid2"><button className="btn sec" type="button" onClick={() => setMode(null)}>انصراف</button><button className="btn" type="button" disabled={busy || !endsOn || (!!amount && !amountRial)} onClick={renew}>ثبت تمدید</button></div>
            </Card>
          ) : mode === 'end' ? (
            <Card className="form">
              <span className="lbl cardh">پایان زودتر از موعد</span>
              <div className="field"><label htmlFor="re">دلیل</label><input id="re" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="مثلاً پیمانکار عوض شد" /></div>
              <div className="grid2"><button className="btn sec" type="button" onClick={() => setMode(null)}>انصراف</button><button className="btn crit" type="button" disabled={busy || reason.trim().length < 3} onClick={end}>ثبت پایان</button></div>
            </Card>
          ) : (
            <div className="grid2"><button className="btn sec" type="button" onClick={() => setMode('end')}>پایان قرارداد</button><button className="btn" type="button" onClick={() => setMode('renew')}>تمدید</button></div>
          )
        ) : null}
      </main>
    </>
  );
}
