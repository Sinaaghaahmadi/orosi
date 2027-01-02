'use client';
import { DocStrip } from '@/components/Docs';
import { useCallback, useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, Empty, ErrorNote, Row, Skeleton } from '@/components/ui';
import { api, ApiError, apiUrl, type Debtor, type Payment, type UnitRow } from '@/lib/api';
import { faDigits, jalaliDate, jalaliDateTime, toman } from '@/lib/format';
import { asciiDigits, tomanToRial } from '@/lib/input';
import { useSession } from '@/lib/session';

const states:Record<string,string>={review:'نیازمند تأیید',posted:'مطابق دفتر',excluded:'رد یا برگشت',difference:'اختلاف مبلغ',unknown:'نامشخص',duplicate:'تکراری',ambiguous:'چند دریافت مشابه'};
function Compare({building}:{building:string}){
 const [rows,set]=useState<{reference:string;rial:string;state:string}[]>([]),[error,say]=useState(''),[mode,pick]=useState(''),[busy,wait]=useState(false);
 return <Card><details><summary>تطبیق آزمایشی واریزهای بانک</summary>
 <p className="lbl">فایل CSV بدون سرستون، هر سطر شماره پیگیری و مبلغ ریال با جداکننده ویرگول. فقط واریزهای مثبت، حداکثر هزار سطر. این بررسی سند یا تأیید پرداخت ایجاد نمی‌کند.</p>
 <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e=>{
 const file=e.target.files?.[0];if(!file)return;e.target.value='';set([]);say('');pick('');wait(true);
 try{
 if(file.size>300000)throw Error('فایل بیش از ۳۰۰ کیلوبایت است');
 const input=(await file.text()).split(/\r?\n/).filter(x=>x.trim()).map(x=>{
 const cells=x.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).split(',');if(cells.length!==2)throw Error('هر ردیف باید دو ستون داشته باشد');
 return {reference:cells[0].trim(),rial:cells[1].trim()}});
 set(await api<typeof rows>('/buildings/'+building+'/dues/compare',{json:{rows:input}}))
 }catch(err){say(err instanceof Error?err.message:'خطای بررسی')}finally{wait(false)}
 }}/>
 <output>{busy?'در حال تطبیق…':error}</output>
 {!!rows.length&&<><label className="field">نتیجه<select value={mode} onChange={e=>pick(e.target.value)}><option value="">همه ردیف‌ها</option>{Object.entries(states).map(([k,v])=><option key={k} value={k}>{v} • {faDigits(rows.filter(x=>x.state===k).length)}</option>)}</select></label>
 {rows.filter(r=>!mode||r.state===mode).map((x,i)=><div className="row" key={i}><span>{x.reference||'بدون شناسه'} • {states[x.state]}</span><b>{faDigits(x.rial)} ریال</b></div>)}</>}
 </details></Card>
}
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
  const [search, setSearch] = useState('');
  const [unitId, setUnitId] = useState('');
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [debtors, setDebtors] = useState<Debtor[] | null>(null);

  const [balanceError, setBalanceError] = useState(false);
  const balance = new Map(debtors?.map(d => [d.unitId, d.owedRial] as const));
  const selected = units?.find(u => u.id === unitId);
  const normalize = (value: string) => asciiDigits(value).toLowerCase().replace(/-/g, '');
  const matches = units?.filter(u => normalize(u.number).includes(normalize(search)));
  const load = useCallback(() => {
    if (!buildingId) return;
    api<Payment[]>(`/buildings/${buildingId}/payments`).then(setList).catch((e) => setError(e.message));
    api<Debtor[]>(`/buildings/${buildingId}/dues/debtors`).then(rows => { setDebtors(rows); setBalanceError(false); }).catch(() => { setDebtors(null); setBalanceError(true); });
  }, [buildingId]);
  useEffect(() => {
    if (!buildingId) return;
    api<UnitRow[]>(`/buildings/${buildingId}/units`).then(setUnits).catch((e) => setError(e.message));
    load();
  }, [buildingId, load]);

  const amountRial = tomanToRial(amount);
  const valid = !!selected && !!debtors && !!unitId && !!amountRial && ref.trim().length >= 2;

  const record = async () => {
    if (!valid || busy || !buildingId || !amountRial) return;
    setBusy(true); setError(null); setOk(null);
    try {
      const p = await api<Payment>(`/buildings/${buildingId}/payments`, { json: { unitId, amountRial, bankReference: ref.trim(), ...(memo.trim() ? { memo: memo.trim() } : {}) } });
      setOk(p.status === 'POSTED' ? `پرداخت ${toman(p.amountRial)} تومان واحد ${faDigits(p.unit.number)} در دفتر ثبت شد.` : `پرداخت واحد ${faDigits(p.unit.number)} ثبت شد و پس از تأیید حسابدار در دفتر می‌نشیند.`);
      setAmount(''); setRef(''); setMemo(''); setUnitId(''); setSearch('');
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

  const remind = async () => {
    if (!buildingId) return;
    setBusy(true); setError(null); setOk(null);
    try {
      const r = await api<{ reminded: number; skipped: number; unreachable: number; people: number }>(`/buildings/${buildingId}/dues/remind`, { json: {} });
      setOk(r.reminded ? `یادآوری برای ${faDigits(r.reminded)} واحد (${faDigits(r.people)} نفر) فرستاده شد.${r.skipped ? ` ${faDigits(r.skipped)} واحد در سه روز گذشته یادآوری گرفته بودند.` : ''}${r.unreachable ? ` ${faDigits(r.unreachable)} واحد هنوز ساکنی در اُرُسی ندارد.` : ''}` : 'همهٔ واحدهای بدهکار در سه روز گذشته یادآوری گرفته‌اند.');
      load();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };
  const remindable = debtors?.filter((d) => d.overdue > 0 && d.reachable && !d.remindedAt).length ?? 0;
  const owedTotal = debtors?.reduce((t, d) => t + BigInt(d.owedRial), 0n) ?? 0n;

  const pending = list?.filter((p) => p.status === 'PENDING') ?? null;
  const recent = list?.filter((p) => p.status !== 'PENDING').slice(0, 20) ?? null;

  return (
    <>
      <TopBar title="پرداخت‌ها" back="/console" />
      <main className="screen financeDesk pairedDesk">
        {buildingId&&process.env.NEXT_PUBLIC_FINANCE_V2==='true'&&<Compare key={buildingId} building={buildingId}/>} 
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}

        <Card className="form">
          <span className="lbl cardh">ثبت پرداخت بانکی</span>
          <div className="field">
            <label htmlFor="unit-search">جست‌وجوی شماره واحد یا بلوک</label>
            <input id="unit-search" value={search} placeholder="مثلاً ۱۲۰۴ یا A-۱۲۰۴" onChange={e => { setSearch(e.target.value); setUnitId(''); }} />
            {matches?.length === 0 && <span role="status">واحدی پیدا نشد.</span>}
            <label htmlFor="unit">واحد و ماندهٔ بدهی</label>
            <select id="unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              <option value="">انتخاب واحد…</option>
              {matches?.map(u => <option key={u.id} value={u.id}>واحد {faDigits(u.number)} · {!debtors ? 'مانده نامشخص' : balance.has(u.id) ? `بدهی ${toman(balance.get(u.id)!)} تومان` : 'بدون بدهی'}</option>)}
            </select>
            {selected?.latestStatement && <span className="hint">مبلغ اولیهٔ آخرین صورت‌حساب {toman(selected.latestStatement.amountRial)} تومان</span>}
            {selected && debtors && !balance.has(selected.id) && <span role="status">این واحد بدهی ندارد. مبلغ واریز و شمارهٔ واحد را دوباره بررسی کنید.</span>}
            {balanceError && <button type="button" className="btn sec" onClick={load}>مانده دریافت نشد، تلاش دوباره</button>}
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

        <div className="payment-lists">
          <Card>
            <span className="lbl cardh">در انتظار تأیید حسابدار</span>
            <div className="list">
              {pending === null ? <Skeleton h={56} n={2} /> : pending.length === 0 ? <Empty text="پرداختی در انتظار تأیید نیست." /> : pending.map((p) => {
                const mine = p.maker.id === me?.id;
                return (
                  <div key={p.id} style={{ display: 'grid', gap: 8 }}>
                    <Row title={`واحد ${faDigits(p.unit.number)} · ${p.bankReference}`} sub={`${p.maker.displayName ?? 'مدیر'} · ${p.paidOn ? `واریز ${jalaliDate(p.paidOn)} · ` : ''}${jalaliDateTime(p.createdAt)}${p.memo ? ' · ' + p.memo : ''}`} trailing={<><Amount rial={p.amountRial} size="table" />{p.source === 'RESIDENT' ? <span className="chip">گزارش ساکن</span> : null}</>} />
                    {p.hasReceipt ? <DocStrip items={[{ key: p.id, src: apiUrl(`/buildings/${buildingId}/dues/payments/${p.id}/receipt`), mime: 'image/jpeg', label: 'رسید واریز', sub: `واحد ${faDigits(p.unit.number)}` }]} /> : null}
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
            <span className="lbl cardh">واحدهای بدهکار</span>
            {debtors && debtors.length ? <span className="lbl">{faDigits(debtors.length)} واحد · جمع مانده {toman(owedTotal.toString())} تومان</span> : null}
            <div className="list">
              {balanceError ? <p>مانده‌ها در دسترس نیستند.</p> : debtors === null ? <Skeleton h={48} n={2} /> : debtors.length === 0 ? <Empty text="هیچ واحدی بدهکار نیست." /> : debtors.map((d) => (
                <Row key={d.unitId} title={`واحد ${faDigits(d.number)}`} sub={`${d.overdue ? `${faDigits(d.overdue)} صورت‌حساب سررسیدگذشته${d.overdueSince ? ` از ${jalaliDate(d.overdueSince)}` : ''}` : 'هنوز سررسید نشده'}${d.remindedAt ? ` · یادآوری ${jalaliDate(d.remindedAt)}` : !d.reachable ? ' · هنوز ساکنی در اُرُسی ندارد' : ''}`} trailing={<Amount rial={d.owedRial} size="table" />} />
              ))}
            </div>
            {debtors && debtors.some((d) => d.overdue > 0) ? (
              <>
                <button className="btn sec" type="button" disabled={busy || remindable === 0} onClick={() => void remind()}>{remindable ? `یادآوری به ${faDigits(remindable)} واحد سررسیدگذشته` : 'یادآوری‌ها فرستاده شده'}</button>
                <span className="lbl">یادآوری داخل اپ و پیامک به مالک و ساکن واحد می‌رسد. هر واحد هر سه روز یک بار.</span>
              </>
            ) : null}
          </Card>

          <Card>
            <span className="lbl cardh">پرداخت‌های اخیر</span>
            <div className="list">
              {recent === null ? <Skeleton h={56} n={2} /> : recent.length === 0 ? <Empty text="هنوز پرداختی ثبت نشده است." /> : recent.map((p) => (
                <Row key={p.id} title={`واحد ${faDigits(p.unit.number)} · ${p.bankReference}`} sub={`${p.source === 'RESIDENT' ? 'گزارش ساکن · ' : ''}${jalaliDateTime(p.decidedAt ?? p.createdAt)}${p.reason ? ' · ' + p.reason : ''}`} trailing={<><Amount rial={p.amountRial} size="table" /><span className={`chip ${PAY_STATUS[p.status].tone}`}>{PAY_STATUS[p.status].label}</span></>} />
              ))}
            </div>
          </Card>
        </div>
      </main>
    </>
  );
}
