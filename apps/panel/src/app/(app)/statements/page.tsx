'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MonthPane } from '@/components/Emblem';
import { TopBar } from '@/components/Shell';
import { Amount, Empty, ErrorNote, Eyebrow, Row, Skeleton, StatusChip } from '@/components/ui';
import { api, type Statement } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { useSession } from '@/lib/session';

/** OA-04 Statements */
export default function StatementsPage() {
  const router = useRouter();
  const { unit } = useSession();
  const [rows, setRows] = useState<Statement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Statement[]>('/statements').then(setRows).catch((e) => setError(e.message)); }, []);
  return (
    <>
      <TopBar title="صورت‌حساب‌ها" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {unit ? <Link href="/dues" className="card lobby-card">
          <Eyebrow brand="حساب">حساب واحد</Eyebrow>
          <span className="lbl">گزارش واریز کارت‌به‌کارت، سابقهٔ پرداخت‌ها و گواهی عدم بدهی</span>
        </Link> : null}
        <div className="list card">
          {rows === null ? <Skeleton h={56} n={4} /> : rows.length === 0 ? <Empty text="هنوز صورت‌حسابی منتشر نشده است." /> : rows.map((s) => (
            <Row key={s.id} lead={<MonthPane month={s.period.month} />} onClick={() => router.push(`/statements/${s.id}`)} title={`${s.period.label} · واحد ${faDigits(s.unit.number)}`} sub={`${s.building.name} · مهلت ${jalaliDate(s.dueDate)}`} trailing={<><span className="lbl">مبلغ اولیه</span><Amount rial={s.amountRial} size="table" /><StatusChip status={s.status} /></>} />
          ))}
        </div>
      </main>
    </>
  );
}
