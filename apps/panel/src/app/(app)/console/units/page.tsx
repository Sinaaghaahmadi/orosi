'use client';
import { useEffect, useMemo, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Amount, Card, Empty, ErrorNote, Row, Skeleton, StatusChip } from '@/components/ui';
import { api, type UnitRow } from '@/lib/api';
import { area, faDigits } from '@/lib/format';
import { useSession } from '@/lib/session';

const OCC: Record<UnitRow['occupancy'], string> = { owner: 'مالک‌نشین', tenant: 'مستأجر', proxy: 'نماینده' };

/** MP-02 Units & people (mobile companion of the manager panel). */
export default function UnitsPage() {
  const { buildingId } = useSession();
  const [rows, setRows] = useState<UnitRow[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'DUE' | 'OVERDUE' | 'PAID' | 'PARTIAL'>('all');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (buildingId) api<UnitRow[]>(`/buildings/${buildingId}/units`).then(setRows).catch((e) => setError(e.message)); }, [buildingId]);

  const stats = useMemo(() => {
    if (!rows) return null;
    const by = (s: string) => rows.filter((r) => r.latestStatement?.status === s).length;
    return { total: rows.length, paid: by('PAID'), due: by('DUE'), overdue: by('OVERDUE'), partial: by('PARTIAL') };
  }, [rows]);
  const list = rows?.filter((r) => filter === 'all' || r.latestStatement?.status === filter) ?? null;

  return (
    <>
      <TopBar title="واحدها و افراد" sub={stats ? `${faDigits(stats.total)} واحد · ${faDigits(stats.paid)} پرداخت‌شده · ${faDigits(stats.total - stats.paid)} باقی‌مانده` : undefined} back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        <div className="filters" role="group" aria-label="فیلتر وضعیت">
          {([['all', 'همه'], ['DUE', 'در مهلت'], ['PARTIAL', 'جزئی'], ['OVERDUE', 'سررسیدگذشته'], ['PAID', 'پرداخت‌شده']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        <Card>
          <div className="list">
            {list === null ? <Skeleton h={56} n={6} /> : list.length === 0 ? <Empty text="واحدی با این وضعیت نیست." /> : list.map((u) => (
              <Row key={u.id} lead={<span className="lead brass" aria-hidden="true">{faDigits(u.number)}</span>} title={`واحد ${faDigits(u.number)}`} sub={`${area(u.areaM2)} م² · طبقه ${faDigits(u.floor)} · ${OCC[u.occupancy]}`} trailing={u.latestStatement ? <><Amount rial={u.latestStatement.amountRial} size="table" /><StatusChip status={u.latestStatement.status} /></> : <span className="chip neutral">بدون صورت‌حساب</span>} />
            ))}
          </div>
        </Card>
        <p className="lbl" style={{ fontSize: '.8125rem', color: 'var(--text2)' }}>نمایشگر لابی فقط درصد وصول را نشان می‌دهد؛ این فهرست فقط برای مدیر، حسابدار و هیئت‌مدیره است.</p>
      </main>
    </>
  );
}
