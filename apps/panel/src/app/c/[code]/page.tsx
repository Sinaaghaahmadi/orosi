'use client';
import { useLoad } from '@/components/ServiceHub';
import { Retry } from '@/components/Retry';
import { useParams } from 'next/navigation';
import { GlassWindow } from '@/components/Emblem';
import { faDigits, jalaliDate } from '@/lib/format';

type Check = { valid: false; found?: undefined } | { valid: boolean; found: true; building: string; unit: string; number: number; issuedAt: string; validUntil: string; ledgerHash: string | null };

/** PB-02 Public check of a no-debt certificate: building, unit, dates, valid or not. No names, no amounts. */
export default function ClearanceCheck() {
  const { code } = useParams<{ code: string }>();
  const { data: c, error, refresh } = useLoad<Check>(`/vc/${encodeURIComponent(code)}`);
  return (
    <main className="signin clearance">
      <GlassWindow className="med" />
      {error ? <Retry message="استعلام انجام نشد. اعتبار گواهی هنوز مشخص نیست." retry={refresh} /> : !c ? <p className="tag">در حال استعلام…</p> : c.found ? (
        <>
          <h1>{c.valid ? 'گواهی عدم بدهی معتبر است' : 'این گواهی منقضی شده است'}</h1>
          <dl className="kv">
            <dt>ساختمان</dt><dd>{c.building}</dd>
            <dt>واحد</dt><dd>{faDigits(c.unit)}</dd>
            <dt>شمارهٔ گواهی</dt><dd>{faDigits(c.number)}</dd>
            <dt>تاریخ صدور</dt><dd>{jalaliDate(c.issuedAt, { day: 'numeric', month: 'long', year: 'numeric' })}</dd>
            <dt>معتبر تا</dt><dd>{jalaliDate(c.validUntil, { day: 'numeric', month: 'long', year: 'numeric' })}</dd>
            {c.ledgerHash ? <><dt>اثر دفتر</dt><dd><bdi className="ltr">{c.ledgerHash.slice(0, 4).toUpperCase()}·{c.ledgerHash.slice(-4).toUpperCase()}</bdi></dd></> : null}
          </dl>
          <p className="tag">این گواهی وقتی صادر شده که در دفتر ساختمان هیچ بدهی‌ای برای این واحد ثبت نبوده است. از آن روز به بعد را مدیر ساختمان تأیید می‌کند.</p>
        </>
      ) : (
        <>
          <h1>گواهی‌ای با این کد پیدا نشد</h1>
          <p className="tag">کد را دوباره با دقت وارد کنید، یا از فروشنده بخواهید گواهی تازه از اُرُسی بگیرد.</p>
        </>
      )}
    </main>
  );
}
