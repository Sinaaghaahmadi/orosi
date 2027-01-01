'use client';
import { useLoad } from '@/components/ServiceHub';
import { Retry } from '@/components/Retry';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MonthPane } from '@/components/Emblem';
import { TopBar } from '@/components/Shell';
import { Amount, Empty, Eyebrow, Row, Skeleton, StatusChip } from '@/components/ui';
import { type Statement } from '@/lib/api';
import { faDigits, jalaliDate } from '@/lib/format';
import { useSession } from '@/lib/session';

/** OA-04 Statements */
export default function StatementsPage() {
  const router = useRouter();
  const { unit } = useSession();
  const { data: rows, error, refresh } = useLoad<Statement[]>('/statements');
  return (
    <>
      <TopBar title="صورت‌حساب‌ها" />
      <main className="screen">
        {unit ? <Link href="/dues" className="card lobby-card">
          <Eyebrow brand="حساب">حساب واحد</Eyebrow>
          <span className="lbl">گزارش واریز کارت‌به‌کارت، سابقهٔ پرداخت‌ها و گواهی عدم بدهی</span>
        </Link> : null}
        <div className="list card">
          {error ? <Retry message={error} retry={refresh} /> : !rows ? <Skeleton h={56} n={4} /> : rows.length === 0 ? <Empty text="هنوز صورت‌حسابی منتشر نشده است." /> : rows.map((s) => (
            <Row key={s.id} lead={<MonthPane month={s.period.month} />} onClick={() => router.push(`/statements/${s.id}`)} title={`${s.period.label} · واحد ${faDigits(s.unit.number)}`} sub={`${s.building.name} · مهلت ${jalaliDate(s.dueDate)}`} trailing={<><span className="lbl">مبلغ اولیه</span><Amount rial={s.amountRial} size="table" /><StatusChip status={s.status} /></>} />
          ))}
        </div>
      </main>
    </>
  );
}
