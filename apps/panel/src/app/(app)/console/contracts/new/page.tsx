'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { JalaliDate } from '@/components/JalaliDate';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, ErrorNote } from '@/components/ui';
import { api, type Contract, type ContractKind } from '@/lib/api';
import { CATEGORY, CYCLE, KIND } from '@/lib/contracts';
import { readDoc } from '@/lib/files';
import { faDigits, toman } from '@/lib/format';
import { tomanToRial } from '@/lib/input';
import { jalaliParts } from '@/lib/jalali';
import { useSession } from '@/lib/session';

/** CT-02 A contract, policy or permit: what, with whom, until when, for how much, and its scan. */
export default function NewContractPage() {
  return <StaffGate roles={['MANAGER']} title="قرارداد تازه" back="/console/contracts"><NewContract /></StaffGate>;
}

function NewContract() {
  const router = useRouter();
  const { buildingId } = useSession();
  const [years] = useState(() => { const y = jalaliParts(new Date())[0]; return [y - 1, y, y + 1, y + 2, y + 3, y + 4, y + 5]; });
  const [kind, setKind] = useState<ContractKind>('SERVICE');
  const [category, setCategory] = useState('elevator');
  const [title, setTitle] = useState('');
  const [vendor, setVendor] = useState('');
  const [phone, setPhone] = useState('');
  const [startsOn, setStartsOn] = useState<string | null>(null);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [cycle, setCycle] = useState<'MONTH' | 'YEAR' | 'TOTAL'>('MONTH');
  const [notice, setNotice] = useState(30);
  const [note, setNote] = useState('');
  const [doc, setDoc] = useState<{ mime: string; dataBase64: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountRial = amount ? tomanToRial(amount) : null;
  const ok = title.trim().length >= 3 && !!endsOn && (!amount || !!amountRial) && (!startsOn || startsOn < endsOn);
  const submit = () => {
    if (!buildingId || !endsOn) return;
    setBusy(true); setError(null);
    api<Contract>(`/buildings/${buildingId}/contracts`, {
      json: {
        kind, category, title: title.trim(), endsOn, noticeDays: notice,
        ...(vendor.trim() ? { vendor: vendor.trim() } : {}), ...(phone.trim() ? { vendorPhone: phone.trim() } : {}),
        ...(startsOn ? { startsOn } : {}), ...(amountRial ? { amountRial, cycle } : {}), ...(note.trim() ? { note: note.trim() } : {}),
        ...(doc ? { doc: { mime: doc.mime, dataBase64: doc.dataBase64 } } : {}),
      },
    })
      .then((c) => router.replace(`/console/contracts/${c.id}`))
      .catch((e) => { setError(e.message); setBusy(false); });
  };

  return (
    <>
      <TopBar title="قرارداد تازه" back="/console/contracts" />
      <main className="screen financeDesk">
        {error ? <ErrorNote message={error} /> : null}
        <Card>
          <form className="form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="filters" role="group" aria-label="نوع">
              {(Object.keys(KIND) as ContractKind[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND[k]}</button>)}
            </div>
            <div className="field"><label htmlFor="cat">موضوع</label>
              <select id="cat" value={category} onChange={(e) => setCategory(e.target.value)}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </div>
            <div className="field"><label htmlFor="ti">عنوان</label><input id="ti" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={kind === 'LICENSE' ? 'مثلاً گواهی استاندارد آسانسور' : kind === 'INSURANCE' ? 'مثلاً بیمهٔ آتش‌سوزی مشاعات' : 'مثلاً سرویس ماهانهٔ آسانسور'} /></div>
            <div className="grid2">
              <div className="field"><label htmlFor="ve">{kind === 'SERVICE' ? 'پیمانکار' : kind === 'INSURANCE' ? 'بیمه‌گر' : 'صادرکننده'}</label><input id="ve" value={vendor} onChange={(e) => setVendor(e.target.value)} maxLength={120} /></div>
              <div className="field ltr"><label htmlFor="ph">تلفن</label><input id="ph" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" maxLength={24} /></div>
            </div>
            <JalaliDate id="so" label="شروع (اختیاری)" value={startsOn} onChange={setStartsOn} years={years} />
            <JalaliDate id="eo" label="پایان" value={endsOn} onChange={setEndsOn} years={years.slice(1)} />
            {!endsOn ? <span className="hint">روز پایان را انتخاب کنید.</span> : null}
            <div className="field"><span>یادآوری چند روز پیش از پایان</span>
              <div className="filters" role="group" aria-label="یادآوری">{[15, 30, 60, 90].map((n) => <button key={n} type="button" aria-pressed={notice === n} onClick={() => setNotice(n)}>{faDigits(n)} روز</button>)}</div>
            </div>
            <div className="grid2">
              <div className="field num"><label htmlFor="am">مبلغ (تومان، اختیاری)</label><input id="am" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />{amountRial ? <span className="hint">{toman(amountRial)} تومان</span> : amount ? <span className="hint" style={{ color: 'var(--crit)' }}>فقط رقم، به تومان</span> : null}</div>
              <div className="field"><label htmlFor="cy">دورهٔ پرداخت</label><select id="cy" value={cycle} onChange={(e) => setCycle(e.target.value as typeof cycle)}>{Object.entries(CYCLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            </div>
            <div className="field"><label htmlFor="no">یادداشت (شرایط، پوشش، تعهدها)</label><textarea id="no" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></div>
            <div className="field"><span>سند (عکس یا PDF)</span>
              {doc ? <div className="grid2"><span className="lbl">{doc.name}</span><button type="button" className="btn sec" onClick={() => setDoc(null)}>برداشتن</button></div> : (
                <input type="file" accept="image/*,application/pdf" aria-label="سند" onChange={(e) => { const f = e.target.files?.[0]; if (f) readDoc(f).then(setDoc).catch((er) => setError(er.message || 'این فایل خوانده نشد')); }} />
              )}
            </div>
            <button className="btn" type="submit" disabled={busy || !ok}>{busy ? '…' : 'ثبت'}</button>
          </form>
        </Card>
      </main>
    </>
  );
}
