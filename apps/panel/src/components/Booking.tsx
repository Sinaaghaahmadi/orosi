'use client';
import Link from 'next/link';
import type { Booking, BookingStatus, Facility } from '@/lib/api';
import { BOOK_STATUS, hoursSummary, KIND, span, whenFa } from '@/lib/booking';
import { faDigits, toman } from '@/lib/format';

export function BookStatus({ status }: { status: BookingStatus }) {
  const s = BOOK_STATUS[status];
  return <span className={`chip ${s.tone}`}>{s.label}</span>;
}

/** A space as a card: what it is, when it opens, what it costs. */
export function FacilityCard({ f }: { f: Facility }) {
  const fee = BigInt(f.feeRial) > 0n;
  const dep = BigInt(f.depositRial) > 0n;
  return (
    <Link href={`/booking/space/${f.id}`} className={`space k-${f.kind.toLowerCase()}`}>
      <span className="glyph" aria-hidden="true">{KIND[f.kind].glyph}</span>
      <div className="grow">
        <span className="t">{f.name}{f.active ? null : <small className="off"> · غیرفعال</small>}</span>
        <small>{f.mode === 'SHARED' ? `سانس ${faDigits(f.slotMinutes)} دقیقه‌ای · ${faDigits(f.capacity)} نفر هم‌زمان` : `اختصاصی · ${faDigits(f.slotMinutes / 60)} ساعت · تا ${faDigits(f.capacity)} نفر`}</small>
        {hoursSummary(f.hours).slice(0, 2).map((h) => <small key={h} className="hrs">{h}</small>)}
        <span className="tags">
          {fee ? <i>{toman(f.feeRial)} تومان</i> : <i>رایگان</i>}
          {dep ? <i>ودیعه {toman(f.depositRial)}</i> : null}
          {f.needsApproval ? <i>با تأیید مدیر</i> : <i>قطعی فوری</i>}
          {f.weeklyCap ? <i>{faDigits(f.weeklyCap)} سانس در هفته</i> : null}
        </span>
      </div>
    </Link>
  );
}

export function BookingRow({ b, desk = false }: { b: Booking; desk?: boolean }) {
  return (
    <Link href={`/booking/b/${b.id}`} className="row req">
      <span className={`req-k bk k-${b.facility.kind.toLowerCase()}`} aria-hidden="true">{KIND[b.facility.kind].glyph}</span>
      <div className="grow">
        <span className="t">{b.facility.name}{desk ? ` · واحد ${faDigits(b.unit.number)}` : ''}</span>
        <small>{desk ? span(b.startAt, b.endAt) : whenFa(b.startAt)} · {faDigits(b.people)} نفر{b.audience !== 'ALL' ? ` · ${b.audienceFa}` : ''}</small>
      </div>
      <div className="trail"><BookStatus status={b.status} /></div>
    </Link>
  );
}
