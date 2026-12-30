'use client';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Amount, Card, ErrorNote, Row, Seal, Skeleton, StatusChip } from '@/components/ui';
import { api, type Statement } from '@/lib/api';
import { toman, area, faDigits, jalaliDate } from '@/lib/format';
import { DocStrip } from '@/components/Docs';
import { statementDocs } from '@/lib/docs';

/** OA-05 Statement detail: every line with its basis and evidence; the closing seal; pay. */
export default function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [s, setS] = useState<Statement | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Statement>(`/statements/${id}`).then(setS).catch((e) => setError(e.message)); }, [id]);

  const assigned=s?.lines.filter(l=>l.split) ?? [];
  const owners=assigned.reduce((t,l)=>t+BigInt(l.split!.owner),0n);
  const tenants=assigned.reduce((t,l)=>t+BigInt(l.split!.tenant),0n);
  return (
    <>
      <TopBar title={s ? `صورت‌حساب ${s.period.label}` : 'صورت‌حساب'} sub={s ? `واحد ${faDigits(s.unit.number)} · ${s.building.name}` : undefined} back="/statements" />
      <main className="screen">
        {assigned.length>0 && <Card className="royal">
          <b>سهم‌های توافقی در زمان صدور</b>
          <div>مالک · {toman(String(owners))} تومان</div>
          <div>مستأجر · {toman(String(tenants))} تومان</div>
          <span className="lbl">فقط اقلام تفکیک‌شده در این جمع هستند. پرداخت‌ها از ماندهٔ کل واحد کسر می‌شوند.</span>
        </Card>}
        {error ? <ErrorNote message={error} /> : null}
        {!s ? <><Skeleton h={120} /><Skeleton h={200} /></> : (
          <>
            {s.status === 'OVERDUE' ? <div className="banner crit">شارژ {s.period.label} از {jalaliDate(s.dueDate)} سررسید گذشته است. برای پرداخت یا گفت‌وگو با مدیر ساختمان، از همین‌جا اقدام کنید.</div> : null}
            <Card className="royal">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="lbl cardh">{s.status === 'PAID' ? 'پرداخت‌شده' : 'قابل پرداخت'}</span><StatusChip status={s.status} /></div>
              <Amount rial={s.amountRial} size="hero" />
              <span className="lbl">مهلت پرداخت: {jalaliDate(s.dueDate, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
            </Card>
            <Card className="parch">
              <span className="lbl cardh">ریز شارژ</span>
              <div className="list">
                {s.lines.map((l, i) => (
                  <div key={i} className="stline">
                    <Row title={l.label} sub={area(l.basis)+(l.split?' · مالک '+toman(l.split.owner)+' و مستأجر '+toman(l.split.tenant)+' تومان':'')} trailing={<Amount rial={l.amountRial} size="table" />} />
                    {l.docs?.length ? <DocStrip size="sm" items={statementDocs(s.building.id, l.docs)} /> : null}
                  </div>
                ))}
              </div>
              <span className="lbl">اسناد زیر هر قلم، فاکتورها و گزارش‌های هزینه‌هایی است که در {s.period.label} از همان صندوق پرداخت شده است. برای دیدن کامل هر سند رویش بزنید.</span>
            </Card>
            <Card className="sunk">
              <Seal color={s.status === 'PAID' ? 'emerald' : 'ruby'} label={s.status === 'PAID' ? 'پرداخت شد' : 'بسته شد'} text={`بسته‌شده توسط حسابدار${s.period.closedBy ? ` (${s.period.closedBy})` : ''}${s.period.closedAt ? ' · ' + jalaliDate(s.period.closedAt) : ''}`} />
              <dl className="kv">
                <dt>شناسه‌ی صورت‌حساب</dt><dd><bdi className="ltr">{s.id.slice(-8).toUpperCase()}</bdi></dd>
                <dt>اثر انگشت</dt><dd><bdi className="ltr">{s.hash.slice(0, 4).toUpperCase()}·{s.hash.slice(4, 8).toUpperCase()}·{s.hash.slice(-4).toUpperCase()}</bdi></dd>
                <dt>پرداخت به</dt><dd>حساب {s.building.name}{s.building.bankName ? ` · ${s.building.bankName}` : ''}</dd>
                {s.building.ibanMasked ? <><dt>شماره‌ی شبا</dt><dd><bdi className="ltr">{s.building.ibanMasked}</bdi></dd></> : null}
              </dl>
            </Card>
            {s.status !== 'PAID' ? (
              <>
                <button className="btn" type="button" disabled title="درگاه بانک در نسخه‌ی ۰٫۳ فعال می‌شود">پرداخت <Amount rial={s.amountRial} /></button>
                <Link className="btn sec" href={`/dues?amount=${s.amountRial}`}>کارت‌به‌کارت یا واریز کرده‌ام: گزارش واریز</Link>
                <p className="lbl" style={{ textAlign: 'center', fontSize: '.8125rem', color: 'var(--text2)' }}>درگاه بانک بعداً فعال می‌شود. تا آن موقع واریزتان را گزارش کنید تا حسابدار با صورت‌حساب بانک تطبیق دهد و در دفتر بنشیند.</p>
              </>
            ) : null}
            <Link className="btn sec" href="/help">سؤال درباره‌ی یک قلم</Link>
            <p className="lbl" style={{ fontSize: '.75rem', color: 'var(--text3)' }}>معادل رسمی: {faDigits(s.amountRial.replace(/\B(?=(\d{3})+(?!\d))/g, '٬'))} ریال</p>
          </>
        )}
      </main>
    </>
  );
}
