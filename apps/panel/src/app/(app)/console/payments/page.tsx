'use client';
import { useCallback, useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, Empty, ErrorNote, Row, Skeleton } from '@/components/ui';
import { api, ApiError, type Payment, type UnitRow } from '@/lib/api';
import { faDigits, jalaliDateTime, toman } from '@/lib/format';
import { tomanToRial } from '@/lib/input';
import { useSession } from '@/lib/session';

const PAY_STATUS: Record<Payment['status'], { label: string; tone: string }> = {
  PENDING: { label: 'در انتظار تأیید حسابدار', tone: 'warn' },
  POSTED: { label: 'ثبت‌شده در دفتر', tone: 'ok' },
  REJECTED: { label: 'ردشده', tone: 'crit' },
};

/**
 * MP-04 Payments (maker–checker). The manager records a bank payment; it waits for the accountant, who confirms it
 * against the bank statement (or rejects it with a reason). A payment the accountant records is posted at once.
 */
export default function PaymentsPage() {
  return <StaffGate roles={['MANAGER', 'ACCOUNTANT']} title="پرداخت‌ها"><Payments /></StaffGate>;
}

function Payments() {
  const { buildingId, roles, me } = useSession();
  const checker = roles.includes('ACCOUNTANT') || roles.includes('ADMIN');
  const [units, setUnits] = useState<UnitRow[] | null>(null);
  const [list, setList] = useState<Payment[] | null>(null);
  const [unitId, setUnitId] = useState('');
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(() => {
    if (!buildingId) return;
    api<Payment[]>(`/buildings/${buildingId}/payments`).then(setList).catch((e) => setError(e.message));
  }, [buildingId]);
  useEffect(() => {
    if (!buildingId) return;
    api<UnitRow[]>(`/buildings/${buildingId}/units`).then(setUnits).catch((e) => setError(e.message));
    load();
  }, [buildingId, load]);

  const amountRial = tomanToRial(amount);
  const valid = !!unitId && !!amountRial && ref.trim().length >= 2;

  const record = async () => {
    if (!buildingId || !amountRial) return;
    setBusy(true); setError(null); setOk(null);
    try {
      const p = await api<Payment>(`/buildings/${buildingId}/payments`, { json: { unitId, amountRial, bankReference: ref.trim(), ...(memo.trim() ? { memo: memo.trim() } : {}) } });
      setOk(p.status === 'POSTED' ? `پرداخت ${toman(p.amountRial)} تومان واحد ${faDigits(p.unit.number)} در دفتر ثبت شد.` : `پرداخت واحد ${faDigits(p.unit.number)} ثبت شد و پس از تأیید حسابدار در دفتر می‌نشیند.`);
      setAmount(''); setRef(''); setMemo(''); setUnitId('');
      load();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  const decide = async (p: Payment, action: 'confirm' | 'reject') => {
    if (!buildingId) return;
    setBusy(true); setError(null); setOk(null);
    try {
      await api<Payment>(`/buildings/${buildingId}/payments/${p.id}/${action}`, { json: action === 'reject' ? { reason: reason.trim() } : {} });
      setOk(action === 'confirm' ? `پرداخت واحد ${faDigits(p.unit.number)} تأیید و در دفتر ثبت شد.` : `پرداخت واحد ${faDigits(p.unit.number)} رد شد.`);
      setRejecting(null); setReason('');
      load();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  const pending = list?.filter((p) => p.status === 'PENDING') ?? null;
  const recent = list?.filter((p) => p.status !== 'PENDING').slice(0, 20) ?? null;

  return (
    <>
      <TopBar title="پرداخت‌ها" back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}

        <Card className="form">
          <span className="lbl cardh">ثبت پرداخت بانکی</span>
          <div className="field">
            <label htmlFor="unit">واحد</label>
            <select id="unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              <option value="">انتخاب واحد…</option>
              {units?.map((u) => <option key={u.id} value={u.id}>واحد {faDigits(u.number)}{u.latestStatement ? ` · ${toman(u.latestStatement.amountRial)} تومان` : ''}</option>)}
            </select>
          </div>
          <div className="field num">
            <label htmlFor="amt">مبلغ واریزی (تومان)</label>
            <input id="amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {amount && !amountRial ? <span className="hint" style={{ color: 'var(--crit)' }}>مبلغ را به تومان و فقط با رقم وارد کنید.</span> : amountRial ? <span className="hint">{toman(amountRial)} تومان</span> : null}
          </div>
          <div className="field">
            <label htmlFor="ref">شماره‌ی پیگیری بانک</label>
            <input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} dir="ltr" />
          </div>
          <div className="field">
            <label htmlFor="memo">یادداشت (اختیاری)</label>
            <input id="memo" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={200} />
          </div>
          <button className="btn" type="button" disabled={busy || !valid} onClick={() => void record()}>{busy ? '…' : 'ثبت پرداخت'}</button>
          <span className="lbl">{checker ? 'پرداختی که شما (حسابدار) ثبت می‌کنید مستقیم در دفتر می‌نشیند.' : 'پرداختی که مدیر ثبت می‌کند تا تأیید حسابدار در دفتر نمی‌نشیند. هیچ گره‌ای تنها نیست.'}</span>
        </Card>

        <Card>
          <span className="lbl cardh">در انتظار تأیید حسابدار</span>
          <div className="list">
            {pending === null ? <Skeleton h={56} n={2} /> : pending.length === 0 ? <Empty text="پرداختی در انتظار تأیید نیست." /> : pending.map((p) => {
              const mine = p.maker.id === me?.id;
              return (
                <div key={p.id} style={{ display: 'grid', gap: 8 }}>
                  <Row title={`واحد ${faDigits(p.unit.number)} · ${p.bankReference}`} sub={`${p.maker.displayName ?? 'مدیر'} · ${jalaliDateTime(p.createdAt)}${p.memo ? ' · ' + p.memo : ''}`} trailing={<Amount rial={p.amountRial} size="table" />} />
                  {checker && !mine ? (
                    rejecting === p.id ? (
                      <div className="form">
                        <div className="field"><label htmlFor={`r-${p.id}`}>دلیل رد (دست‌کم ۱۰ کاراکتر)</label><input id={`r-${p.id}`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: در صورت‌حساب بانک پیدا نشد." /></div>
                        <div className="grid2"><button className="btn sec" type="button" onClick={() => { setRejecting(null); setReason(''); }}>انصراف</button><button className="btn crit" type="button" disabled={busy || reason.trim().length < 10} onClick={() => void decide(p, 'reject')}>ثبت رد</button></div>
                      </div>
                    ) : (
                      <div className="grid2"><button className="btn crit" type="button" disabled={busy} onClick={() => setRejecting(p.id)}>رد</button><button className="btn" type="button" disabled={busy} onClick={() => void decide(p, 'confirm')}>تأیید و ثبت</button></div>
                    )
                  ) : checker && mine ? <span className="lbl">ثبت‌کننده‌ی این پرداخت شمایید؛ حسابدار دیگری باید تأیید کند.</span> : null}
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <span className="lbl cardh">پرداخت‌های اخیر</span>
          <div className="list">
            {recent === null ? <Skeleton h={56} n={2} /> : recent.length === 0 ? <Empty text="هنوز پرداختی ثبت نشده است." /> : recent.map((p) => (
              <Row key={p.id} title={`واحد ${faDigits(p.unit.number)} · ${p.bankReference}`} sub={`${jalaliDateTime(p.decidedAt ?? p.createdAt)}${p.reason ? ' · ' + p.reason : ''}`} trailing={<><Amount rial={p.amountRial} size="table" /><span className={`chip ${PAY_STATUS[p.status].tone}`}>{PAY_STATUS[p.status].label}</span></>} />
            ))}
          </div>
        </Card>
      </main>
    </>
  );
}
