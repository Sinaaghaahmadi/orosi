'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, Empty, ErrorNote, Row, Skeleton, StatusChip } from '@/components/ui';
import { api, ApiError, type UnitRow } from '@/lib/api';
import { area, faDigits, jalaliDate } from '@/lib/format';
import { asciiDigits } from '@/lib/input';
import { useSession } from '@/lib/session';

const OCC: Record<UnitRow['occupancy'], string> = { owner: 'مالک‌نشین', tenant: 'مستأجر', proxy: 'نماینده' };

/** MP-02 Units & people (mobile companion of the manager panel). */
export default function UnitsPage() {
  return <StaffGate roles={['MANAGER', 'ACCOUNTANT', 'BOARD']} title="واحدها و افراد"><Units /></StaffGate>;
}

function Units() {
  const { buildingId, roles } = useSession();
  const canAdd = roles.includes('MANAGER') || roles.includes('ADMIN');
  const [rows, setRows] = useState<UnitRow[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'DUE' | 'OVERDUE' | 'PAID' | 'PARTIAL'>('all');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { if (buildingId) api<UnitRow[]>(`/buildings/${buildingId}/units`).then(setRows).catch((e) => setError(e.message)); }, [buildingId]);
  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    if (!rows) return null;
    const by = (s: string) => rows.filter((r) => r.standing === s).length;
    return { total: rows.length, billed: rows.filter((r) => r.standing).length, paid: by('PAID'), due: by('DUE'), overdue: by('OVERDUE'), partial: by('PARTIAL') };
  }, [rows]);
  const list = rows?.filter((r) => filter === 'all' || r.standing === filter) ?? null;

  return (
    <>
      <TopBar title="واحدها و افراد" sub={stats ? `${faDigits(stats.total)} واحد · ${faDigits(stats.paid)} پرداخت‌شده · ${faDigits(stats.billed - stats.paid)} باقی‌مانده` : undefined} back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        <div className="filters" role="group" aria-label="فیلتر وضعیت">
          {([['all', 'همه'], ['DUE', 'در مهلت'], ['PARTIAL', 'جزئی'], ['OVERDUE', 'سررسیدگذشته'], ['PAID', 'پرداخت‌شده']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        <Card>
          <div className="list">
            {list === null ? <Skeleton h={56} n={6} /> : list.length === 0 ? <Empty text="واحدی با این وضعیت نیست." /> : list.map((u) => (
              <div key={u.id}>
                <Row lead={<span className="lead brass" aria-hidden="true">{faDigits(u.number)}</span>} title={`واحد ${faDigits(u.number)}`} sub={`${area(u.areaM2)} م² · طبقه ${faDigits(u.floor)} · ${OCC[u.occupancy]} · ساکنان: ${u.residentCount === null ? 'ثبت نشده' : faDigits(u.residentCount)}${u.oldestOverdue ? ` · سررسید گذشته از ${jalaliDate(u.oldestOverdue.dueDate)}${u.overdueCount > 1 ? ` (${faDigits(u.overdueCount)} ماه)` : ''}` : ''}`} trailing={u.latestStatement ? <><Amount rial={u.oldestOverdue?.amountRial ?? u.latestStatement.amountRial} size="table" /><StatusChip status={u.standing ?? u.latestStatement.status} /></> : <span className="chip neutral">بدون صورت‌حساب</span>} />
                {canAdd ? <ResidentCountEditor buildingId={buildingId!} unitId={u.id} initialCount={u.residentCount} onSaved={load} /> : null}
              </div>
            ))}
          </div>
        </Card>
        {canAdd ? (
          <Link href="/console/import" className="card sheetcta">
            <span className="lbl cardh">بارگذاری از اکسل</span>
            <span className="lbl">همه‌ی واحدها، مالکان و مستأجران را با یک فایل وارد کنید. ستون‌ها خودکار تشخیص داده می‌شوند و پیش از ثبت، ردیف‌به‌ردیف پیش‌نمایش می‌بینید.</span>
          </Link>
        ) : null}
        {canAdd && buildingId ? <AddUnit buildingId={buildingId} onAdded={load} /> : null}
        <p className="lbl" style={{ fontSize: '.8125rem', color: 'var(--text2)' }}>نمایشگر لابی فقط درصد وصول را نشان می‌دهد؛ این فهرست فقط برای مدیر، حسابدار و هیئت‌مدیره است.</p>
      </main>
    </>
  );
}

/** Persist the verified number of actual residents; never infer it from app accounts or roles. */
function ResidentCountEditor({ buildingId, unitId, initialCount, onSaved }: { buildingId: string; unitId: string; initialCount: number | null; onSaved: () => void }) {
  const [value, setValue] = useState(initialCount === null ? '' : String(initialCount));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setValue(initialCount === null ? '' : String(initialCount)); }, [initialCount]);
  const count = asciiDigits(value);
  const valid = /^[0-9]{1,4}$/.test(count) && Number(count) <= 1000;
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await api(`/buildings/${buildingId}/units/${unitId}/residents`, { json: { residentCount: Number(count) } });
      setMsg('تعداد ساکنان ذخیره شد.'); onSaved();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : 'ذخیره تعداد ساکنان ناموفق بود.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="field num" style={{ padding: '0 1rem 1rem' }}>
      <label htmlFor={`residents-${unitId}`}>تعداد ساکنان واقعی · مبنای شارژ نفری</label>
      <div className="grid2">
        <input id={`residents-${unitId}`} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="مثلاً ۳" />
        <button className="btn sec" type="button" disabled={busy || !valid || Number(count) === initialCount} onClick={() => void save()}>{busy ? 'در حال ذخیره…' : 'ذخیره تعداد'}</button>
      </div>
      {msg ? <span className="hint" role="status">{msg}</span> : <span className="hint">عدد صفر برای واحد بدون ساکن و خالی قابل ثبت است؛ مقدار خالی یعنی هنوز تأیید نشده.</span>}
    </div>
  );
}

/** Add one unit (manager or admin). Number, floor and area: the area is what the operating charge is shared by. */
function AddUnit({ buildingId, onAdded }: { buildingId: string; onAdded: () => void }) {
  const [number, setNumber] = useState('');
  const [floor, setFloor] = useState('');
  const [m2, setM2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const num = asciiDigits(number);
  const fl = asciiDigits(floor).replace(/^−/, '-');
  const ar = asciiDigits(m2).replace('٫', '.').replace('/', '.');
  const valid = /^[0-9A-Za-z-]{1,10}$/.test(num) && /^-?\d{1,3}$/.test(fl) && Number(fl) >= -5 && /^\d{1,6}(\.\d{1,2})?$/.test(ar) && Number(ar) > 0;

  const add = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<unknown[]>(`/buildings/${buildingId}/units`, { json: { units: [{ number: num, floor: Number(fl), areaM2: ar }] } });
      setMsg(r.length ? { ok: true, text: `واحد ${faDigits(num)} اضافه شد.` } : { ok: false, text: `واحد ${faDigits(num)} از قبل وجود دارد.` });
      if (r.length) { setNumber(''); setFloor(''); setM2(''); onAdded(); }
    } catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'خطا' }); }
    finally { setBusy(false); }
  };

  return (
    <Card className="form">
      <span className="lbl cardh">افزودن واحد</span>
      {msg ? <div className={`banner ${msg.ok ? 'ok' : 'crit'}`} role="status">{msg.text}</div> : null}
      <div className="grid2">
        <div className="field num"><label htmlFor="un">شماره‌ی واحد</label><input id="un" value={number} onChange={(e) => setNumber(e.target.value)} /></div>
        <div className="field num"><label htmlFor="uf">طبقه</label><input id="uf" inputMode="numeric" value={floor} onChange={(e) => setFloor(e.target.value)} /></div>
      </div>
      <div className="field num"><label htmlFor="ua">متراژ (متر مربع)</label><input id="ua" inputMode="decimal" value={m2} onChange={(e) => setM2(e.target.value)} /><span className="hint">شارژ جاری به نسبت متراژ تقسیم می‌شود.</span></div>
      <button className="btn" type="button" disabled={busy || !valid} onClick={() => void add()}>{busy ? '…' : 'افزودن واحد'}</button>
    </Card>
  );
}
