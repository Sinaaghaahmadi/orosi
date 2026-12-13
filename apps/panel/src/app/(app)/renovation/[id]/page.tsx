'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { JalaliDate } from '@/components/JalaliDate';
import { TopBar } from '@/components/Shell';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, ApiError, type Permit } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { jalaliParts } from '@/lib/jalali';
import { LOUD, PHASE, ymdOf } from '@/lib/renovation';
import { useSession } from '@/lib/session';

/** RN-03 One permit: what, who, when; the office decides here; the unit closes or cancels it. */
export default function PermitPage() {
  const { id } = useParams<{ id: string }>();
  const { buildingId, roles, unit } = useSession();
  const office = roles.some((r) => ['MANAGER', 'BOARD', 'ADMIN'].includes(r));
  const asker = roles.some((r) => ['OWNER', 'PROXY'].includes(r));
  const [p, setP] = useState<Permit | null>(null);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (buildingId) api<Permit>(`/buildings/${buildingId}/renovations/${id}`).then(setP).catch((e) => setError(e.message));
  }, [buildingId, id, tick]);

  const act = async (path: string, json: unknown, done: string) => {
    setBusy(true); setError(null); setOk(null);
    try { await api(`/buildings/${buildingId}/renovations/${id}/${path}`, { json }); setOk(done); setTick((t) => t + 1); } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); } finally { setBusy(false); }
  };
  const mineUnit = !!p && unit?.id === p.unit.id;
  const canClose = !!p && (office || (asker && mineUnit));

  return (
    <>
      <TopBar title={p ? `مجوز بازسازی واحد ${faDigits(p.unit.number)}` : 'مجوز بازسازی'} back="/renovation" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {!p ? <Skeleton h={220} /> : (
          <>
            <Card>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <b>{p.scopeFa.join('، ')}</b>
                <span className={`chip ${p.workingNow ? 'ok' : PHASE[p.phase].tone}`}>{p.workingNow ? 'الان کار می‌کنند' : PHASE[p.phase].label}</span>
              </div>
              <span className="lbl">شمارهٔ {faDigits(p.number)} · واحد {faDigits(p.unit.number)}{p.unit.block ? ` · بلوک ${p.unit.block}` : ''} · طبقهٔ {faDigits(p.unit.floor)}</span>
              <p style={{ margin: 0 }}>{p.description}</p>
              <dl className="kv">
                <dt>روزها</dt><dd>{jalaliDate(p.startsOn)} تا {jalaliDate(p.endsOn)} ({faDigits(p.days)} روز)</dd>
                <dt>ساعت کار</dt><dd>{faDigits(p.hoursFrom)} تا {faDigits(p.hoursTo)} · جمعه‌ها تعطیل</dd>
                {p.contractor ? <><dt>پیمانکار</dt><dd>{p.contractor}{p.contractorPhone ? <> · <a href={`tel:${p.contractorPhone}`} dir="ltr">{faDigits(p.contractorPhone)}</a></> : null}</dd></> : null}
                {p.crew ? <><dt>اکیپ</dt><dd>{faDigits(p.crew)} نفر</dd></> : null}
                {p.requestedBy ? <><dt>درخواست‌دهنده</dt><dd>{p.requestedBy} · {jalaliDate(p.createdAt)}</dd></> : null}
                {p.conditions ? <><dt>شرط‌ها</dt><dd>{p.conditions}</dd></> : null}
                {p.reason ? <><dt>دلیل رد</dt><dd>{p.reason}</dd></> : null}
              </dl>
            </Card>
            {office && p.status === 'REQUESTED' ? <Decide p={p} busy={busy} onSend={(json, done) => act('decide', json, done)} /> : null}
            {canClose && p.status === 'APPROVED' ? <button type="button" className="btn" disabled={busy} onClick={() => act('done', {}, 'مجوز بسته شد و لابی دیگر اکیپ را راه نمی‌دهد.')}>کار تمام شد</button> : null}
            {canClose && (p.status === 'REQUESTED' || p.status === 'APPROVED') ? <button type="button" className="btn sec" disabled={busy} onClick={() => act('cancel', {}, 'لغو شد.')}>لغو مجوز</button> : null}
          </>
        )}
      </main>
    </>
  );
}

function Decide({ p, busy, onSend }: { p: Permit; busy: boolean; onSend: (json: unknown, done: string) => void }) {
  const [years] = useState(() => { const y = jalaliParts(new Date())[0]; return [y, y + 1]; });
  const [conditions, setConditions] = useState('');
  const [endsOn, setEndsOn] = useState<string | null>(p.endsOn);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  return (
    <Card>
      <span className="lbl cardh">تصمیم</span>
      {!rejecting ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); onSend({ approve: true, ...(conditions.trim() ? { conditions: conditions.trim() } : {}), ...(endsOn && endsOn !== p.endsOn ? { endsOn: ymdOf(endsOn) } : {}) }, p.scope.some((x) => LOUD.includes(x)) ? 'تأیید شد؛ واحد، لابی و همسایه‌های بالا و پایین خبردار شدند.' : 'تأیید شد؛ واحد و لابی خبردار شدند.'); }}>
          <div className="field"><label htmlFor="cn">شرط‌ها (اختیاری)</label><textarea id="cn" rows={3} value={conditions} onChange={(e) => setConditions(e.target.value)} maxLength={1000} placeholder="مثلاً نخاله تا ساعت ۱۸ بیرون برود؛ کف آسانسور پوشانده شود" /></div>
          <JalaliDate id="de" label="روز پایان (برای کوتاه یا بلند کردن)" value={endsOn} onChange={setEndsOn} years={years} />
          <div className="grid2">
            <button className="btn" type="submit" disabled={busy}>تأیید</button>
            <button className="btn sec" type="button" onClick={() => setRejecting(true)}>رد</button>
          </div>
        </form>
      ) : (
        <form className="form" onSubmit={(e) => { e.preventDefault(); onSend({ approve: false, reason: reason.trim() }, 'رد شد و به واحد خبر داده شد.'); }}>
          <div className="field"><label htmlFor="rs">دلیل رد</label><textarea id="rs" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="بنویسید واحد چه کند تا مجوز بگیرد" /></div>
          <div className="grid2">
            <button className="btn" type="submit" disabled={busy || reason.trim().length < 5}>رد درخواست</button>
            <button className="btn sec" type="button" onClick={() => setRejecting(false)}>بازگشت</button>
          </div>
        </form>
      )}
    </Card>
  );
}
