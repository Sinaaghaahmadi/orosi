'use client';
import { useLoad } from '@/components/ServiceHub';
import { Retry } from '@/components/Retry';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Row, Skeleton } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { type ImportListItem, JOB_FA, templateUrl, uploadSheet } from '@/lib/imports';
import { useSession } from '@/lib/session';

/** IM-01 Bring a building in from a spreadsheet: template, upload, and past imports. */
export default function ImportPage() {
  return <StaffGate roles={['MANAGER']} title="بارگذاری از اکسل"><Upload /></StaffGate>;
}

function Upload() {
  const { buildingId } = useSession();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: list, error: listError, refresh } = useLoad<ImportListItem[]>(buildingId ? `/buildings/${buildingId}/imports` : '');

  const send = async (f: File | undefined) => {
    if (!f || !buildingId) return;
    setError(null);
    if (f.size > 700 * 1024) { setError('فایل بزرگ‌تر از ۷۰۰ کیلوبایت است.'); return; }
    setBusy(true);
    try { const job = await uploadSheet(buildingId, f); router.push(`/console/import/${job.id}`); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'بارگذاری انجام نشد'); setBusy(false); }
  };

  return (
    <>
      <TopBar title="بارگذاری از اکسل" sub="واحدها و ساکنان، یک‌جا" back="/console/units" />
      <main className="screen financeDesk pairedDesk">
        {error ? <ErrorNote message={error} /> : null}
        <Card className="form">
          <span className="lbl cardh">فایل واحدها و ساکنان</span>
          <label
            className={`dropzone${over ? ' over' : ''}${busy ? ' busy' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); void send(e.dataTransfer.files[0]); }}
          >
            <input ref={input} type="file" accept=".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => void send(e.target.files?.[0])} disabled={busy} />
            <b>{busy ? 'در حال خواندن و بررسی…' : 'فایل را اینجا رها کنید یا بزنید'}</b>
            <small>xlsx یا csv، تا ۲٬۰۰۰ ردیف. چیزی ثبت نمی‌شود تا پیش‌نمایش را ببینید و تأیید کنید.</small>
          </label>
          {buildingId ? <a className="btn sec" href={templateUrl(buildingId)} download>دریافت فایل نمونه</a> : null}
          <ul className="hintlist">
            <li>نام ستون‌ها لازم نیست دقیق باشد: «واحد»، «Unit No»، «موبایل مالک» یا حتی ستون بی‌نام پر از شماره، همه تشخیص داده می‌شوند.</li>
            <li>هر دو چیدمان را می‌خواند: یک ردیف برای هر واحد با ستون‌های مالک و مستأجر، یا یک ردیف برای هر نفر با ستون «نقش».</li>
            <li>ارقام فارسی، «ي» و «ك» عربی، «همکف»، «۱۲۵٫۵ متر» و شماره‌ی بی‌صفر (912…) درست خوانده می‌شوند.</li>
            <li>کسی که حساب دارد همان لحظه به واحدش اضافه می‌شود؛ بقیه دعوت می‌شوند و با همان شماره وارد می‌شوند.</li>
          </ul>
        </Card>
        <Card>
          <span className="lbl cardh">بارگذاری‌های پیشین</span>
          <div className="list">
            {listError ? <Retry message={listError} retry={refresh} /> : !list ? <Skeleton h={56} n={2} /> : list.length === 0 ? <Empty text="هنوز فایلی بارگذاری نشده است." /> : list.map((j) => (
              <Row key={j.id} onClick={() => router.push(`/console/import/${j.id}`)} title={<bdi>{j.fileName}</bdi>}
                sub={`${jalaliDate(j.createdAt)}${j.actor.displayName ? ` · ${j.actor.displayName}` : ''} · ${faDigits(j.summary.rows)} ردیف${j.summary.committed ? ` · ${faDigits(j.summary.committed.units)} واحد، ${faDigits(j.summary.committed.added + j.summary.committed.invited)} نفر` : ''}`}
                trailing={<span className={`chip ${JOB_FA[j.status].tone}`}>{JOB_FA[j.status].fa}</span>} />
            ))}
          </div>
        </Card>
      </main>
    </>
  );
}
