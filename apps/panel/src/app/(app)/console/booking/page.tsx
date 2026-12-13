'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookingRow } from '@/components/Booking';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, type BookingDesk } from '@/lib/api';
import { tehranDate } from '@/lib/booking';
import { faDigits } from '@/lib/format';
import { useSession } from '@/lib/session';

/** MB-01 «تالار» desk: today's sessions to check in, requests to approve, deposits to inspect, and 30-day use. */
export default function BookingDeskPage() {
  return <StaffGate roles={['MANAGER', 'BOARD', 'STAFF', 'LOBBY']} title="میز تالار"><Desk /></StaffGate>;
}

function Desk() {
  const { buildingId, roles, loading, isStaff, atDesk } = useSession();
  const [plus, setPlus] = useState(0);
  const [data, setData] = useState<BookingDesk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const manager = roles.some((r) => r === 'MANAGER' || r === 'BOARD' || r === 'ADMIN');
  const date = tehranDate(plus);

  useEffect(() => {
    if (buildingId) api<BookingDesk>(`/buildings/${buildingId}/bookings/desk?date=${date}`).then(setData).catch((e) => setError(e.message));
  }, [buildingId, date]);
  const d = data?.date === date ? data : null;

  return (
    <>
      <TopBar title="میز تالار" sub="رزرو فضاهای مشترک" back={loading ? undefined : isStaff ? "/console" : atDesk ? "/lobby" : undefined} />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {d ? (
          <div className="tiles">
            {d.usage.map((u) => (
              <div key={u.facilityId} className="tile"><b>{faDigits(u.usePct)}٪</b><span>{u.name}</span><span>{faDigits(u.bookings)} رزرو · غیبت {faDigits(u.noShowPct)}٪</span></div>
            ))}
          </div>
        ) : <Skeleton h={80} />}
        <p className="lbl" style={{ margin: 0 }}>درصد استفاده از ظرفیت در ۳۰ روز گذشته.</p>

        {manager ? <Link className="btn sec" href="/console/booking/spaces">فضاها، ساعت‌ها و بستن موقت</Link> : null}

        {d && d.pending.length ? (
          <Card>
            <p className="lbl cardh">منتظر تأیید ({faDigits(d.pending.length)})</p>
            <div className="list">{d.pending.map((b) => <BookingRow key={b.id} b={b} desk />)}</div>
          </Card>
        ) : null}

        <div className="filters" role="group" aria-label="روز">
          <button type="button" aria-pressed={plus === 0} onClick={() => setPlus(0)}>امروز</button>
          <button type="button" aria-pressed={plus === 1} onClick={() => setPlus(1)}>فردا</button>
          <button type="button" aria-pressed={plus === -1} onClick={() => setPlus(-1)}>دیروز</button>
        </div>
        <Card>
          <div className="list">
            {!d ? <Skeleton h={56} n={3} /> : d.today.length === 0 ? <Empty text="این روز رزروی نیست." /> : d.today.map((b) => <BookingRow key={b.id} b={b} desk />)}
          </div>
        </Card>

        {d && d.deposits.length ? (
          <Card>
            <p className="lbl cardh">ودیعه‌های منتظر بازدید</p>
            <div className="list">{d.deposits.map((b) => <BookingRow key={b.id} b={b} desk />)}</div>
          </Card>
        ) : null}
      </main>
    </>
  );
}
