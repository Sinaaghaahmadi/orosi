'use client';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { BookStatus } from '@/components/Booking';
import { TopBar } from '@/components/Shell';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { api, type BookingDetail } from '@/lib/api';
import { BOOK_STATUS, KIND, span, whenFa } from '@/lib/booking';
import { faDigits, jalaliDateTime, toman } from '@/lib/format';
import { useSession } from '@/lib/session';

const EVENT_FA: Record<string, string> = {
  created: 'ثبت شد', cancel: 'لغو شد', 'late-cancel': 'لغو دیرهنگام', approve: 'تأیید مدیر', reject: 'رد شد', promoted: 'از صف انتظار جا گرفت',
  'check-in': 'ورود ثبت شد', 'no-show': 'غیبت ثبت شد', 'auto-no-show': 'غیبت (بدون ورود)', expired: 'سانس گذشت', closure: 'بسته شدن فضا',
  'inspect-ok': 'بازدید: سالم', 'inspect-damage': 'بازدید: خسارت',
};

/** BK-03 One booking: its state, the money, and what the viewer may do. */
export default function BookingPage() {
  const { id } = useParams<{ id: string }>();
  const fresh = useSearchParams().get('new') === '1';
  const { buildingId } = useSession();
  const [b, setB] = useState<BookingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'' | 'cancel' | 'reject' | 'damage'>('');
  const [text, setText] = useState('');

  const base = buildingId ? `/buildings/${buildingId}/bookings/${id}` : '';
  const load = useCallback(() => { if (base) api<BookingDetail>(base).then(setB).catch((e) => setError(e.message)); }, [base]);
  useEffect(load, [load]);

  async function act(path: string, json: unknown) {
    setBusy(true); setError(null);
    try { setB(await api<BookingDetail>(`${base}/${path}`, { json })); setPanel(''); setText(''); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  if (!b) return <><TopBar title="رزرو" back="/booking" /><main className="screen">{error ? <ErrorNote message={error} /> : <Skeleton h={160} n={2} />}</main></>;
  const dep = BigInt(b.depositRial) > 0n;
  const fee = BigInt(b.feeRial) > 0n;
  const freshNote = fresh && b.events.length === 1 ? (b.status === 'CONFIRMED' ? 'رزرو قطعی شد. پیامک تأیید هم فرستادیم.' : b.status === 'PENDING' ? 'درخواست ثبت شد. نتیجهٔ تأیید مدیر را پیامک می‌کنیم.' : `در صف انتظارید (نفر ${faDigits(b.waitPos ?? 1)}). جا که باز شود خودکار رزرو می‌شود.`) : null;

  return (
    <>
      <TopBar title={b.facility.name} sub={KIND[b.facility.kind].fa} back="/booking" />
      <main className="screen">
        {freshNote ? <div className="banner ok" role="status">{freshNote}</div> : null}
        {error ? <ErrorNote message={error} /> : null}
        <Card className="royal">
          <div className="head-row"><span className="cardh">{whenFa(b.startAt)}</span><BookStatus status={b.status} /></div>
          <dl className="kv">
            <dt>سانس</dt><dd>{span(b.startAt, b.endAt)}{b.audience !== 'ALL' ? ` · ${b.audienceFa}` : ''}</dd>
            <dt>واحد</dt><dd>{faDigits(b.unit.number)}{b.user.displayName ? ` · ${b.user.displayName}` : ''}</dd>
            <dt>نفرات</dt><dd>{faDigits(b.people)}</dd>
            {b.waitPos ? <><dt>جای شما در صف</dt><dd>نفر {faDigits(b.waitPos)}</dd></> : null}
            {fee ? <><dt>هزینه</dt><dd>{toman(b.feeRial)} تومان</dd></> : null}
            {dep ? <><dt>ودیعه</dt><dd>{toman(b.depositRial)} تومان{b.inspection === 'OK' ? ' · قابل برگشت' : b.inspection === 'DAMAGE' ? ' · نگه داشته شد' : ''}</dd></> : null}
            {b.note ? <><dt>مناسبت</dt><dd>{b.note}</dd></> : null}
            {b.reason ? <><dt>توضیح</dt><dd>{b.reason}</dd></> : null}
            {b.inspectionNote ? <><dt>بازدید</dt><dd>{b.inspectionNote}</dd></> : null}
          </dl>
        </Card>

        {b.can.cancel ? (
          <Card>
            {panel === 'cancel' ? (
              <>
                {b.can.lateCancel ? <p className="banner warn">کمتر از {faDigits(b.facility.cancelHours)} ساعت به سانس مانده؛ این لغو مثل یک غیبت حساب می‌شود.</p> : null}
                {!b.can.self ? <label className="field"><span>دلیل لغو (برای ساکن)</span><input value={text} onChange={(e) => setText(e.target.value)} /></label> : null}
                <div className="grid2">
                  <button className="btn crit" type="button" disabled={busy || (!b.can.self && text.trim().length < 5)} onClick={() => void act('cancel', text.trim() ? { reason: text.trim() } : {})}>بله، لغو شود</button>
                  <button className="btn sec" type="button" onClick={() => setPanel('')}>منصرف شدم</button>
                </div>
              </>
            ) : <button className="btn crit" type="button" onClick={() => setPanel('cancel')}>{b.status === 'WAITLIST' ? 'خروج از صف' : 'لغو رزرو'}</button>}
          </Card>
        ) : null}

        {b.can.decide ? (
          <Card>
            <p className="lbl cardh">تصمیم مدیر</p>
            {panel === 'reject' ? (
              <>
                <label className="field"><span>دلیل رد (ساکن می‌بیند)</span><input value={text} onChange={(e) => setText(e.target.value)} /></label>
                <button className="btn crit" type="button" disabled={busy || text.trim().length < 5} onClick={() => void act('decide', { approve: false, reason: text.trim() })}>رد شود</button>
              </>
            ) : (
              <div className="grid2">
                <button className="btn" type="button" disabled={busy} onClick={() => void act('decide', { approve: true })}>تأیید</button>
                <button className="btn sec" type="button" onClick={() => setPanel('reject')}>رد</button>
              </div>
            )}
          </Card>
        ) : null}

        {b.can.checkIn || b.can.noShow ? (
          <Card>
            <p className="lbl cardh">حضور</p>
            <div className="grid2">
              {b.can.checkIn ? <button className="btn" type="button" disabled={busy} onClick={() => void act('attend', { present: true })}>آمد</button> : null}
              {b.can.noShow ? <button className="btn sec" type="button" disabled={busy} onClick={() => void act('attend', { present: false })}>نیامد</button> : null}
            </div>
          </Card>
        ) : null}

        {b.can.inspect && dep ? (
          <Card>
            <p className="lbl cardh">بازدید پس از استفاده</p>
            {panel === 'damage' ? (
              <>
                <label className="field"><span>چه خسارتی؟</span><input value={text} onChange={(e) => setText(e.target.value)} placeholder="مثلاً: یک صندلی شکسته" /></label>
                <button className="btn crit" type="button" disabled={busy || text.trim().length < 5} onClick={() => void act('inspect', { ok: false, note: text.trim() })}>ثبت خسارت</button>
              </>
            ) : (
              <div className="grid2">
                <button className="btn" type="button" disabled={busy} onClick={() => void act('inspect', { ok: true })}>سالم است</button>
                <button className="btn sec" type="button" onClick={() => setPanel('damage')}>خسارت دارد</button>
              </div>
            )}
          </Card>
        ) : null}

        <Card>
          <p className="lbl cardh">روند</p>
          <ol className="timeline">
            {b.events.map((e, i) => (
              <li key={i} className={e.actor && !b.can.self ? 'staff' : ''}>
                <i />
                <div>
                <b>{EVENT_FA[e.kind] ?? e.kind}{e.status && e.kind === 'created' ? ` · ${BOOK_STATUS[e.status].label}` : ''}</b>
                {e.note ? <p>{e.note}</p> : null}
                <small>{jalaliDateTime(e.at)}{e.actor?.displayName ? ` · ${e.actor.displayName}` : ''}</small>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </main>
    </>
  );
}
