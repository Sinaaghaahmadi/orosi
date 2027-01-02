'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { ContractRow } from '@/components/Contracts';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, type Contract } from '@/lib/api';
import { useSession } from '@/lib/session';

/** CT-01 «قراردادها»: what needs attention first, then what is in force, then the past. */
export default function ContractsPage() {
  return <StaffGate roles={['MANAGER', 'ACCOUNTANT', 'BOARD']} title="قراردادها"><Contracts /></StaffGate>;
}

function Contracts() {
  const router = useRouter();
  const { buildingId, roles } = useSession();
  const manager = roles.includes('MANAGER') || roles.includes('ADMIN');
  const [list, setList] = useState<Contract[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (buildingId) api<Contract[]>(`/buildings/${buildingId}/contracts`).then(setList).catch((e) => setError(e.message));
  }, [buildingId]);

  const hot = list?.filter((c) => c.status === 'LAPSED' || c.status === 'ENDING').sort((a, b) => a.daysLeft - b.daysLeft) ?? null;
  const live = list?.filter((c) => c.status === 'ACTIVE') ?? null;
  const past = list?.filter((c) => c.status === 'RENEWED' || c.status === 'ENDED').reverse() ?? null;
  const open = (c: Contract) => router.push(`/console/contracts/${c.id}`);

  return (
    <>
      <TopBar title="قراردادها" back="/console" />
      <main className="screen financeDesk">
        {error ? <ErrorNote message={error} /> : null}
        {manager ? <Link className="btn" href="/console/contracts/new">ثبت قرارداد، بیمه‌نامه یا پروانه</Link> : null}
        <p className="lbl" style={{ margin: 0 }}>اُرُسی تاریخ پایان را به یاد دارد: وقتی قراردادی به روزهای یادآوری‌اش برسد، و اگر تمدید نشده تمام شود، به مدیر و هیئت‌مدیره خبر می‌دهد.</p>

        {hot === null ? <Skeleton h={64} n={2} /> : hot.length ? (
          <Card>
            <span className="lbl cardh">نیاز به تصمیم</span>
            <div className="list">{hot.map((c) => <ContractRow key={c.id} c={c} onClick={() => open(c)} />)}</div>
          </Card>
        ) : null}

        <Card>
          <span className="lbl cardh">برقرار</span>
          <div className="list">
            {live === null ? <Skeleton h={56} n={3} /> : live.length === 0 ? <Empty text="هنوز قراردادی ثبت نشده است." /> : live.map((c) => <ContractRow key={c.id} c={c} onClick={() => open(c)} />)}
          </div>
        </Card>

        {past && past.length ? (
          <Card className="sunk">
            <span className="lbl cardh">گذشته</span>
            <div className="list">{past.map((c) => <ContractRow key={c.id} c={c} onClick={() => open(c)} />)}</div>
          </Card>
        ) : null}
      </main>
    </>
  );
}
