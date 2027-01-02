'use client';
import { useLoad } from '@/components/ServiceHub';
import { Retry } from '@/components/Retry';
import Link from 'next/link';
import { useState } from 'react';
import { BookingRow, FacilityCard } from '@/components/Booking';
import { TopBar } from '@/components/Shell';
import { Card, Empty, Eyebrow, Skeleton } from '@/components/ui';
import { type Booking, type Facility } from '@/lib/api';
import { useSession } from '@/lib/session';

/** BK-01 «تالار»: the building's shared spaces, and my bookings. */
export default function BookingHome() {
  const { buildingId, roles } = useSession();
  const { data: spaces, error, refresh } = useLoad<Facility[]>(buildingId ? `/buildings/${buildingId}/facilities` : '');
  const mine = useLoad<Booking[]>(buildingId ? `/buildings/${buildingId}/bookings/mine` : '');
  const [now] = useState(() => Date.now());
  const live = (b: Booking) => new Date(b.endAt).getTime() > now && ['PENDING', 'CONFIRMED', 'WAITLIST'].includes(b.status);
  const upcoming = mine.data?.filter(live) ?? [];
  const past = mine.data?.filter((b) => !live(b)) ?? [];
  const desk = roles.some((r) => r === 'MANAGER' || r === 'BOARD' || r === 'STAFF' || r === 'ADMIN');

  return (
    <>
      <TopBar title="تالار" sub="استخر، سالن، باشگاه" />
      <main className="screen">
        {mine.error ? <Retry message={mine.error} retry={mine.refresh} /> : !mine.data ? <Skeleton /> : null}
        <Card className="royal">
          <Eyebrow brand="تالار">فضاهای مشترک، بی‌تماس و بی‌دفترچه</Eyebrow>
          <p className="lbl" style={{ margin: 0 }}>سانس خالی را ببینید و همین‌جا رزرو کنید. اگر پر بود در صف بمانید؛ جا که باز شود پیامک می‌گیرید.</p>
        </Card>
        {desk ? <Link className="btn sec" href="/console/booking">میز تالار</Link> : null}

        {upcoming.length ? (
          <Card>
            <p className="lbl cardh">رزروهای پیش رو</p>
            <div className="list">{upcoming.map((b) => <BookingRow key={b.id} b={b} />)}</div>
          </Card>
        ) : null}

        <div className="spaces">
          {error ? <Retry message={error} retry={refresh} /> : !spaces ? <Skeleton h={120} n={3} /> : spaces.length === 0 ? <Empty text="هنوز فضایی برای رزرو تعریف نشده است." /> : spaces.map((f) => <FacilityCard key={f.id} f={f} />)}
        </div>

        {past.length ? (
          <Card>
            <p className="lbl cardh">سابقه</p>
            <div className="list">{past.slice(0, 10).map((b) => <BookingRow key={b.id} b={b} />)}</div>
          </Card>
        ) : null}
      </main>
    </>
  );
}
