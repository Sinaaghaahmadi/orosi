'use client';
import { use, useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Amount, Card, ErrorNote, Pips, Row, Seal, Skeleton, StatusChip } from '@/components/ui';
import { api, ApiError, type Expense } from '@/lib/api';
import { faDigits, FUND_FA, jalaliDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { DocStrip } from '@/components/Docs';
import { expenseDocs } from '@/lib/docs';


/** BD-02 Expense approval: evidence first, policy line, approve with reason-less tap, reject with a reason ≥10 chars. */
export default function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { buildingId, me, roles, isStaff, loading } = useSession();
  const [e, setE] = useState<Expense | null>(null);
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'view' | 'reject'>('view');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    if (buildingId) api<Expense>(`/buildings/${buildingId}/expenses/${id}`).then((x) => {
      setE(x);
      if (new URLSearchParams(window.location.search).get('upload') === 'failed') setError('هزینه ثبت شد، اما بارگذاری فایل یک یا چند سند انجام نشد. اثر انگشت آن‌ها ثبت است.');
    }).catch((er) => setError(er.message));
  }, [buildingId, id]);

  const isMaker = e && me ? e.maker.id === me.id : false;
  const myRoleCan = e ? roles.some((r) => e.policy.approverRoles.includes(r) || r === 'ADMIN') : false;
  const alreadyDecided = e && me ? e.approvals.some((a) => a.approver?.id === me.id) : false;
  const canAct = e?.status === 'PENDING' && !isMaker && myRoleCan && !alreadyDecided;

  const decide = async (decision: 'approve' | 'reject') => {
    if (!buildingId || !e) return;
    setBusy(true); setError(null);
    try {
      const r = await api<Expense>(`/buildings/${buildingId}/expenses/${e.id}/${decision}`, { json: decision === 'reject' ? { reason } : {} });
      setE(r); setMode('view');
      setOk(decision === 'approve' ? (r.status === 'POSTED' ? 'تأیید شد و در دفتر ثبت شد.' : `تأیید شما ثبت شد. ${faDigits(r.policy.required - r.policy.received)} تأیید دیگر لازم است.`) : 'هزینه رد شد و دلیل در دفتر ثبت شد.');
    } catch (er) { setError(er instanceof ApiError ? er.message : 'خطا'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <TopBar title={e?.title ?? 'هزینه'} sub={e?.vendor ?? undefined} back={loading ? undefined : isStaff ? '/console' : '/home'} />
      <main className="screen financeDesk">
        {error ? <ErrorNote message={error} /> : null}
        {ok ? <div className="banner ok" role="status">{ok}</div> : null}
        {!e ? <><Skeleton h={140} /><Skeleton h={120} /></> : (
          <>
            <Card className="royal">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="lbl">صندوق {FUND_FA[e.fund]} · سطح {e.band}</span><StatusChip status={e.status} /></div>
              <Amount rial={e.amountRial} size="hero" />
              <span className="lbl">ثبت‌کننده: {e.maker.displayName ?? 'مدیر ساختمان'} · {jalaliDateTime(e.createdAt)}</span>
            </Card>

            <Card>
              <span className="lbl cardh">مستندات ({faDigits(e.evidence.length)})</span>
              {buildingId ? <DocStrip items={expenseDocs(buildingId, e)} /> : null}
              <span className="lbl">برای دیدن هر سند در اندازهٔ کامل رویش بزنید. هر فایل با اثر انگشت SHA-256 ثبت شده و پس از ثبت قابل تغییر نیست.</span>
            </Card>

            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Pips required={e.policy.required} received={e.policy.received} /><b>{faDigits(e.policy.received)} از {faDigits(e.policy.required)} تأیید</b></div>
              <span className="lbl">سیاست: {e.band === 'C' ? '۲ تأیید هیئت‌مدیره و ۲ پیش‌فاکتور' : e.band === 'B' ? '۱ تأیید هیئت‌مدیره و ۱ پیش‌فاکتور' : '۱ تأیید مدیر یا هیئت‌مدیره'} · هیچ گره‌ای تنها نیست.</span>
              <div className="list">
                {e.approvals.map((a) => <Row key={a.id} title={a.approver?.displayName ?? '—'} sub={`${jalaliDateTime(a.createdAt)}${a.reason ? ' · ' + a.reason : ''}`} trailing={<StatusChip status={a.decision} />} />)}
              </div>
            </Card>

            {e.entry ? <Card className="sunk"><Seal color="emerald" label="ثبت شد" text="ثبت در دفتر" /><b>سند #{faDigits(e.entry.seq)}</b><bdi className="ltr lbl">{e.entry.hash.slice(0, 24)}…</bdi></Card> : null}

            {e.status === 'PENDING' ? (
              isMaker ? <div className="banner info">شما ثبت‌کننده‌ی این هزینه هستید و نمی‌توانید آن را تأیید کنید.</div>
              : !myRoleCan ? <div className="banner info">نقش شما برای این سطح هزینه تأییدکننده نیست.</div>
              : alreadyDecided ? <div className="banner info">تصمیم شما قبلاً ثبت شده است.</div>
              : mode === 'view' ? (
                <>
                  <button className="btn" type="button" disabled={busy || !canAct} onClick={() => void decide('approve')}>{busy ? '…' : 'تأیید هزینه'}</button>
                  <button className="btn crit" type="button" disabled={busy} onClick={() => setMode('reject')}>رد، با ذکر دلیل</button>
                  <p className="lbl" style={{ fontSize: '.8125rem', color: 'var(--text2)' }}>تأیید برگشت‌ناپذیر است. پس از تأیید نهایی، هزینه در دفتر ثبت می‌شود و اصلاح فقط با سند معکوس ممکن است.</p>
                </>
              ) : (
                <Card>
                  <div className="field"><label htmlFor="reason">دلیل رد (دست‌کم ۱۰ کاراکتر)</label><input id="reason" value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="مثلاً: پیش‌فاکتور دوم ارائه نشده است." /></div>
                  <button className="btn" type="button" disabled={busy || reason.trim().length < 10} onClick={() => void decide('reject')}>ثبت رد</button>
                  <button className="btn sec" type="button" onClick={() => setMode('view')}>انصراف</button>
                </Card>
              )
            ) : null}
          </>
        )}
      </main>
    </>
  );
}
