'use client';
import {FinanceReview} from '@/components/FinanceReview';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Mark, WaxSeal } from '@/components/Emblem';
import { Retry } from '@/components/Retry';
import { TopBar } from '@/components/Shell';
import { Amount, Card, Empty, Pips, Row, Skeleton, StatusChip } from '@/components/ui';
import { api, type BuildingSummary, type ContractSummary, type Expense } from '@/lib/api';
import { leftFa } from '@/lib/contracts';
import type { Lights } from '@/lib/lights';
import { faDigits, periodLabel, ROLE_FA } from '@/lib/format';
import { useSession } from '@/lib/session';

/** MP-01 / BD-04 / AP-01 in one mobile console: approvals inbox, collection, close status, units. */
export default function ConsolePage() {
  const router = useRouter();
  const { buildingId, setBuildingId, roles, isStaff, loading, me, signOut } = useSession();
  const [tasks,setTasks]=useState<{payments:number;expenses:number;billed:number}|null>(null);
  useEffect(()=>{
    if(!buildingId||!isStaff)return;
    let active=true;
    api<{payments:number;expenses:number;billed:number}>('/buildings/'+buildingId+'/charges/checklist')
      .then(x=>{if(active)setTasks(x)}).catch(()=>{if(active)setTasks(null)});
    return ()=>{active=false};
  },[buildingId,isStaff]);
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [pending, setPending] = useState<Expense[] | null>(null);
  const [contracts, setContracts] = useState<ContractSummary | null>(null);
  const [lights, setLights] = useState<Lights | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!buildingId || !isStaff) return;
    let current=true;
    api<BuildingSummary>(`/buildings/${buildingId}`).then(x=>{if(current)setSummary(x)}).catch((e) => {if(current)setError(e.message)});
    api<Expense[]>(`/buildings/${buildingId}/expenses?status=PENDING`).then(x=>{if(current)setPending(x)}).catch((e) => {if(current)setError(e.message)});
    // reading the summary is also what sends the «ending soon» reminders
    api<ContractSummary>(`/buildings/${buildingId}/contracts/summary`).then(x=>{if(current)setContracts(x)}).catch(()=>{if(current)setContracts(null)});
    api<Lights>(`/buildings/${buildingId}/lights`).then(x=>{if(current)setLights(x)}).catch(()=>{if(current)setLights(null)});
    return ()=>{current=false};
  }, [buildingId, isStaff]);

  if (loading) return <main className="screen"><Skeleton h={56} /><Skeleton h={120} n={2} /></main>;
  if (!isStaff) return <><TopBar title="مدیریت" /><main className="screen"><Empty text="این بخش برای مدیر، حسابدار و هیئت‌مدیره است." /></main></>;

  const has = (...rs: string[]) => roles.includes('ADMIN') || rs.some((r) => roles.includes(r as never));
  const canClose = has('ACCOUNTANT');
  const canApprove = has('BOARD', 'MANAGER');
  const buildings = [...new Map((me?.memberships ?? []).map((m) => [m.building.id, m.building])).values()];
  const isAdminAnywhere = !!me?.memberships.some((m) => m.role === 'ADMIN');

  return (
    <>
      <TopBar title="مدیریت" sub={`${summary?.name??''} · ${me?.displayName ?? ''} · ${roles.map((r) => ROLE_FA[r]).join('، ')}`} />
      <main className="screen">
        {buildings.length > 1 ? (
          <div className="field">
            <label htmlFor="bld">ساختمان</label>
            <select id="bld" value={buildingId ?? ''} onChange={(e) => { setError(null); setLights(null); setContracts(null); setSummary(null); setTasks(null); setPending(null); setBuildingId(e.target.value); }}>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        ) : null}

        <div className="card hub">
          <strong>{buildings.find(b => b.id === buildingId)?.name}</strong>
          <span>{roles.map(r => ROLE_FA[r]).join('، ')}</span>
          {has('MANAGER','BOARD')&&<><Link className="btn" href="/building">گزارش مالی ساختمان</Link><Link className="btn sec" href="/console/requests">رسیدگی به درخواست‌ها</Link></>}
          {has('ACCOUNTANT')&&<><Link className="btn" href="/console/payments">ثبت و بررسی واریزها</Link><Link className="btn sec" href="/notify">اعلان آماده برای واحدها</Link></>}
          {has('MANAGER')&&<Link className="metric" href="/changes/review">بررسی تغییرات اعضا ‹</Link>}
          <Link className="metric" href="/support">تیکت‌ها و پاسخ‌ها ‹</Link>
        </div>
        {buildingId&&process.env.NEXT_PUBLIC_FINANCE_V2==='true'&&<FinanceReview key={buildingId} building={buildingId}/>}
        {error ? <Retry message={error} retry={() => window.location.reload()} /> : null}
        {tasks&&summary&&<Card className="royal">
          <span className="lbl cardh">{canClose?'میز حسابدار':has('MANAGER')?'امروز در ساختمان':'پیگیری هیئت‌مدیره'}</span>
          <b>{tasks.billed?faDigits(tasks.billed)+' واحد دارای شارژ در دورهٔ باز':'شارژی در دورهٔ باز ثبت نشده است'}</b>
          <div className="metric">واریزهای منتظر تأیید<b>{faDigits(tasks.payments)}</b></div>
          <a className="metric" href="#expense-review">هزینه‌های باز<b>{faDigits(tasks.expenses)} ‹</b></a>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            {has('MANAGER')&&!tasks.billed&&<Link className="btn sec" href="/console/charges">محاسبهٔ شارژ</Link>}
            {has('MANAGER','ACCOUNTANT')&&<Link className="btn" href="/console/payments">پیگیری واریزها و بدهی</Link>}
            {canClose&&<Link className="btn sec" href="/console/close">کنترل پایان ماه</Link>}
            {has('BOARD')&&<Link className="btn sec" href="/building">گزارش ساختمان</Link>}
          </div>
        </Card>}
        {summary ? (
          <div className="panes">
            <div><b className="num">{summary.collectionPct !== null ? `${faDigits(summary.collectionPct)}٪` : '—'}</b><small>وصول {summary.collectionPeriod ? periodLabel(summary.collectionPeriod.year, summary.collectionPeriod.month).split(' ')[0] : ''}</small></div>
            <div><b className="num">{pending ? faDigits(pending.length) : '…'}</b><small>در انتظار تأیید</small></div>
            <div><b>{summary.openPeriod ? periodLabel(summary.openPeriod.year, summary.openPeriod.month).split(' ')[0] : '—'}</b><small>دوره‌ی باز</small></div>
          </div>
        ) : error ? null : <Skeleton h={80} />}

        <details className="hub"><summary>وضعیت واحدها و وصول شارژ</summary>
        {lights && lights.units.length ? (
          <Link href="/console/lights" className="card lightstrip" aria-label="چراغ‌های ساختمان">
            <span className="lbl cardh">چراغ‌های ساختمان</span>
            <span className="strip" aria-hidden="true">{lights.units.slice(0, 48).map((u) => <span key={u.id}><i className={`lamp p-${u.presence}`} /><i className={`lamp m-${u.pay}`} /></span>)}</span>
            <span className="lbl">{faDigits(lights.presence.active ?? 0)} واحد فعال · {faDigits(lights.pay.paid ?? 0)} پرداخت‌شده{lights.pay.pending ? ` · ${faDigits(lights.pay.pending)} واریز در انتظار تأیید` : ''}{lights.pay.overdue ? ` · ${faDigits(lights.pay.overdue)} سررسیدگذشته` : ''}{(lights.presence.none ?? 0) + (lights.presence.invited ?? 0) ? ` · ${faDigits((lights.presence.none ?? 0) + (lights.presence.invited ?? 0))} واحد هنوز وارد نشده` : ''}</span>
          </Link>
        ) : null}

        </details>
        <Card>
          <span id="expense-review" className="lbl cardh">صندوق تأیید · هیچ گره‌ای تنها نیست</span>
          <div className="list">
            {pending === null ? error ? null : <Skeleton h={56} n={2} /> : pending.length === 0 ? <Empty text="هزینه‌ای در انتظار تأیید نیست." /> : pending.map((e) => (
              <Row key={e.id} onClick={() => router.push(`/console/expenses/${e.id}`)} title={e.title} sub={`${faDigits(e.evidence.length)} سند · سطح ${e.band}${e.vendor ? ' · ' + e.vendor : ''}`} trailing={<><Amount rial={e.amountRial} size="table" /><Pips required={e.policy.required} received={e.policy.received} /></>} />
            ))}
          </div>
          {!canApprove ? <span className="lbl">نقش شما تأییدکننده نیست؛ فهرست فقط برای اطلاع است.</span> : null}
        </Card>

        <details className="hub"><summary>سایر کارهای مدیریت</summary><Card>
          <div className="list">
            {has('MANAGER') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/charges')} title="صدور شارژ ماهانه" sub={summary?.openPeriod ? `دوره‌ی باز: ${periodLabel(summary.openPeriod.year, summary.openPeriod.month)}` : undefined} trailing={<span className="chip neutral">مدیر</span>} /> : null}
            {has('MANAGER', 'ACCOUNTANT') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/payments')} title="پرداخت‌ها" sub={canClose ? 'ثبت و تأیید پرداخت بانکی' : 'ثبت پرداخت بانکی (با تأیید حسابدار)'} trailing={<span className="chip neutral">{canClose ? 'حسابدار' : 'مدیر'}</span>} /> : null}
            <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/requests')} title="میز رسیدگی" sub="خرابی، تعمیر، نظافت و برنامهٔ دوره‌ای" />
            <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/booking')} title="میز تالار" sub="رزرو استخر، سالن و فضاهای مشترک" />
            <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/polls')} title="رأی‌گیری" sub="پرسش از مالکان یا ساکنان، با حد نصاب و نتیجهٔ ماندگار" />
            {has('MANAGER', 'BOARD') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/lobby')} title="میز لابی" sub="مرسوله، مهمان، اطلاعیه به بلوک و واحد، دفتر شیفت" /> : null}
            {has('MANAGER', 'ACCOUNTANT', 'BOARD') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/contracts')} title="قراردادها" sub={contracts?.next ? `${contracts.next.title}: ${leftFa(contracts.next.daysLeft)}` : 'نگهداری، بیمه‌نامه و پروانه، با یادآوری پایان'} trailing={contracts && contracts.lapsed + contracts.ending ? <span className={`chip ${contracts.lapsed ? 'crit' : 'warn'}`}>{faDigits(contracts.lapsed + contracts.ending)}</span> : undefined} /> : null}
            {has('MANAGER', 'BOARD') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/renovation')} title="مجوز بازسازی" sub="درخواست واحدها، شرط‌ها و اکیپ‌های امروز" /> : null}
            {has('MANAGER') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/parking')} title="جاهای پارک" sub="جای هر واحد و جاهای مهمان" trailing={<span className="chip neutral">مدیر</span>} /> : null}
            {has('MANAGER', 'BOARD') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/expenses/new')} title="ثبت هزینه" sub="با فاکتور و پیش‌فاکتور، برای تأیید" /> : null}
            <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/units')} title="واحدها و افراد" sub={summary ? `${faDigits(summary.unitCount)} واحد` : undefined} trailing={<span className="chip neutral">مدیر</span>} />
            {has('MANAGER') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/import')} title="بارگذاری از اکسل" sub="واحدها، مالکان و مستأجران با یک فایل" trailing={<span className="chip neutral">مدیر</span>} /> : null}
            {has('MANAGER') ? <Row lead={<span className="lead brass" aria-hidden="true"><Mark /></span>} onClick={() => router.push('/console/invites')} title="دعوت افراد" sub={roles.includes('ADMIN') ? 'همه‌ی نقش‌ها' : 'مالک، مستأجر، نماینده، کارکنان، لابی‌من، تکنسین'} /> : null}
            <Row lead={<span className="lead bare" aria-hidden="true"><WaxSeal /></span>} onClick={() => router.push('/console/close')} title="بستن ماه" sub={summary?.openPeriod ? `دوره‌ی باز: ${periodLabel(summary.openPeriod.year, summary.openPeriod.month)}` : undefined} trailing={<span className={`chip ${canClose ? 'info' : 'neutral'}`}>{canClose ? 'حسابدار' : 'فقط حسابدار'}</span>} />
            {canClose ? <Row lead={<span className="lead bare" aria-hidden="true"><WaxSeal color="ruby" /></span>} onClick={() => router.push('/console/ledger')} title="دفتر و سند معکوس" sub="اصلاح سند ثبت‌شده" trailing={<span className="chip info">حسابدار</span>} /> : null}
            <Row lead={<span className="lead bare" aria-hidden="true"><WaxSeal color="lapis" /></span>} onClick={() => router.push('/building')} title="مالی ساختمان و دفتر" sub="نمای مالکان" />
            {isAdminAnywhere ? <Row lead={<span className="lead bare" aria-hidden="true"><WaxSeal color="emerald" /></span>} onClick={() => router.push('/console/buildings/new')} title="ساختمان جدید" trailing={<span className="chip neutral">ادمین</span>} /> : null}
          </div>
        </Card>

        </details>
        {summary?.latestClosed ? (
          <Card className="sunk">
            <span className="lbl cardh">آخرین بستن ماه</span>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b>{periodLabel(summary.latestClosed.year, summary.latestClosed.month)}</b><StatusChip status={summary.latestClosed.publishedAt ? 'POSTED' : 'CLOSED'} /></div>
            {summary.latestClosed.hash ? <bdi className="ltr lbl">{summary.latestClosed.hash.slice(0, 24)}…</bdi> : null}
          </Card>
        ) : null}

        <button type="button" className="btn sec" onClick={() => void signOut()}>خروج از حساب</button>
        <Link href="/home" className="lbl" style={{ textAlign: 'center' }}>بازگشت به خانه</Link>
      </main>
    </>
  );
}
