'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, ErrorNote } from '@/components/ui';
import { api, ApiError, type BuildingSummary, type Expense, type Fund } from '@/lib/api';
import { faDigits, FUND_FA, toman } from '@/lib/format';
import { tomanToRial } from '@/lib/input';
import { readDoc } from '@/lib/files';
import { DocStrip } from '@/components/Docs';
import { EVIDENCE_KIND } from '@/lib/docs';
import { useSession } from '@/lib/session';

const CATEGORIES: [string, string][] = [
  ['maintenance', 'تعمیر و نگهداری'], ['elevator', 'آسانسور'], ['cleaning', 'نظافت'], ['utilities', 'آب، برق و گاز'],
  ['security', 'نگهبانی'], ['insurance', 'بیمه'], ['landscaping', 'فضای سبز'], ['other', 'سایر'],
];
const KINDS: [string, string][] = [['INVOICE', 'فاکتور'], ['QUOTE', 'پیش‌فاکتور'], ['PHOTO', 'عکس'], ['MINUTES', 'صورتجلسه'], ['OTHER', 'سایر']];

// Same thresholds as the API (D-47/51), in rials: A ≤ 20M toman, B ≤ 100M toman, C above.
function band(rial: string): { band: 'A' | 'B' | 'C'; quotes: number; rule: string } {
  const r = BigInt(rial);
  if (r <= 200_000_000n) return { band: 'A', quotes: 0, rule: '۱ تأیید مدیر یا هیئت‌مدیره' };
  if (r <= 1_000_000_000n) return { band: 'B', quotes: 1, rule: '۱ تأیید هیئت‌مدیره و ۱ پیش‌فاکتور' };
  return { band: 'C', quotes: 2, rule: '۲ تأیید هیئت‌مدیره و ۲ پیش‌فاکتور' };
}

/** A chosen file, already shrunk (photos) or checked (PDF ≤ 700 KB), with the fingerprint of exactly these bytes. */
interface Ev { kind: string; name: string; sha256: string; mime: string; dataBase64: string; url: string }

async function sha256Of(b64: string): Promise<{ hex: string; bytes: Uint8Array<ArrayBuffer> }> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return { hex: [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''), bytes };
}

/** MP-05 Record a new expense (maker). It waits for approval per band; the maker can never approve it. */
export default function NewExpensePage() {
  return <StaffGate roles={['MANAGER', 'BOARD']} title="ثبت هزینه"><NewExpense /></StaffGate>;
}

function NewExpense() {
  const router = useRouter();
  const { buildingId } = useSession();
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [title, setTitle] = useState('');
  const [vendor, setVendor] = useState('');
  const [category, setCategory] = useState('maintenance');
  const [fund, setFund] = useState<Fund>('OPERATING');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState('INVOICE');
  const [evidence, setEvidence] = useState<Ev[]>([]);
  const [hashing, setHashing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (buildingId) api<BuildingSummary>(`/buildings/${buildingId}`).then(setSummary).catch((e) => setError(e.message)); }, [buildingId]);

  const amountRial = tomanToRial(amount);
  const policy = amountRial ? band(amountRial) : null;
  const invoices = evidence.filter((e) => e.kind === 'INVOICE').length;
  const quotes = evidence.filter((e) => e.kind === 'QUOTE').length;
  const balance = summary ? summary.funds[fund] : null;
  const overBalance = !!(amountRial && balance !== null && BigInt(amountRial) > BigInt(balance));
  const valid = title.trim().length >= 2 && (!vendor || vendor.trim().length >= 2) && !!amountRial && invoices >= 1 && quotes >= (policy?.quotes ?? 0);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setHashing(true);
    try {
      const added: Ev[] = [];
      for (const f of Array.from(files)) {
        const d = await readDoc(f);
        const h = await sha256Of(d.dataBase64);
        added.push({ kind, name: f.name, sha256: h.hex, mime: d.mime, dataBase64: d.dataBase64, url: URL.createObjectURL(new Blob([h.bytes], { type: d.mime })) });
      }
      setEvidence((cur) => [...cur, ...added]);
    } catch (e) { setError(e instanceof Error && e.message ? e.message : 'خواندن فایل ممکن نشد.'); }
    finally { setHashing(false); }
  };

  const submit = async () => {
    if (!buildingId || !amountRial) return;
    setBusy(true); setError(null);
    try {
      const e = await api<Expense>(`/buildings/${buildingId}/expenses`, {
        json: {
          title: title.trim(), ...(vendor.trim() ? { vendor: vendor.trim() } : {}), category, fund, amountRial,
          evidence: evidence.map((v) => ({ kind: v.kind, sha256: v.sha256, fileKey: `upload/${v.name}`.slice(0, 200).padEnd(3, '_') })),
        },
      });
      // then the files themselves; the API checks each against the fingerprint just recorded
      const left = [...e.evidence];
      let failed = 0;
      for (const v of evidence) {
        const k = left.findIndex((x) => x.sha256 === v.sha256 && x.kind === v.kind);
        if (k < 0) continue;
        const [target] = left.splice(k, 1);
        try { await api(`/buildings/${buildingId}/expenses/${e.id}/evidence/${target.id}/file`, { json: { mime: v.mime, dataBase64: v.dataBase64 } }); } catch { failed += 1; }
      }
      router.push(`/console/expenses/${e.id}${failed ? '?upload=failed' : ''}`);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); setBusy(false); }
  };

  return (
    <>
      <TopBar title="ثبت هزینه" sub={summary?.name} back="/console" />
      <main className="screen financeDesk">
        {error ? <ErrorNote message={error} /> : null}
        <Card className="form">
          <div className="field"><label htmlFor="t">عنوان هزینه</label><input id="t" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="مثلاً: تعمیر درب پارکینگ" /></div>
          <div className="field"><label htmlFor="v">فروشنده یا پیمانکار (اختیاری)</label><input id="v" value={vendor} onChange={(e) => setVendor(e.target.value)} maxLength={120} /></div>
          <div className="grid2">
            <div className="field"><label htmlFor="c">دسته</label><select id="c" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="field"><label htmlFor="f">صندوق</label><select id="f" value={fund} onChange={(e) => setFund(e.target.value as Fund)}>{(['OPERATING', 'RESERVE', 'SPECIAL'] as const).map((k) => <option key={k} value={k}>{FUND_FA[k]}</option>)}</select></div>
          </div>
          <div className="field num">
            <label htmlFor="a">مبلغ (تومان)</label>
            <input id="a" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <span className="hint">{balance !== null ? `موجودی صندوق ${FUND_FA[fund]}: ${toman(balance)} تومان` : ''}</span>
          </div>
          {amount && !amountRial ? <div className="banner crit">مبلغ را به تومان و فقط با رقم وارد کنید.</div> : null}
          {overBalance ? <div className="banner crit">مبلغ از موجودی این صندوق بیشتر است و ثبت نمی‌شود.</div> : null}
          {policy ? <div className="banner info">سطح {policy.band}: {policy.rule}.</div> : null}
        </Card>

        <Card className="form">
          <span className="lbl cardh">مستندات</span>
          <div className="grid2">
            <div className="field"><label htmlFor="k">نوع سند</label><select id="k" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="field"><span className="lbl">فایل</span><label htmlFor="file" className="btn sec" style={{ minHeight: 50 }}>انتخاب فایل…</label><input id="file" type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} /></div>
          </div>
          {hashing ? <span className="lbl">در حال آماده کردن فایل…</span> : null}
          {evidence.length ? <DocStrip items={evidence.map((v, i) => ({ key: `${v.sha256}-${i}`, src: v.url, mime: v.mime, label: EVIDENCE_KIND[v.kind] ?? v.kind, sub: v.name }))} /> : null}
          {evidence.map((v, i) => (
            <div key={`${v.sha256}-${i}`} className="ev-row">
              <span>{KINDS.find(([k]) => k === v.kind)?.[1]} · {v.name} <bdi className="ltr lbl">{v.sha256.slice(0, 10)}…</bdi></span>
              <button type="button" className="x" onClick={() => { URL.revokeObjectURL(v.url); setEvidence((cur) => cur.filter((_, j) => j !== i)); }}>حذف</button>
            </div>
          ))}
          <span className="lbl">لازم: ۱ فاکتور{policy?.quotes ? ` و ${faDigits(policy.quotes)} پیش‌فاکتور` : ''} · دارید: {faDigits(invoices)} فاکتور، {faDigits(quotes)} پیش‌فاکتور.</span>
          <span className="lbl" style={{ color: 'var(--text2)' }}>عکس یا PDF تا ۷۰۰ کیلوبایت. عکس‌ها پیش از ارسال کوچک می‌شوند. هر فایل با اثر انگشت SHA-256 ثبت می‌شود و تأییدکننده‌ها و ساکنان همان را می‌بینند.</span>
        </Card>

        <button className="btn" type="button" disabled={busy || hashing || !valid || overBalance} onClick={() => void submit()}>{busy ? '…' : 'ثبت هزینه و ارسال برای تأیید'}</button>
        <span className="lbl" style={{ textAlign: 'center' }}>ثبت‌کننده نمی‌تواند هزینه‌ی خودش را تأیید کند.</span>
      </main>
    </>
  );
}
