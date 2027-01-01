'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useDashboardRead } from '@/lib/useDashboardRead';
import { Retry } from '@/components/Retry';
import { TopBar } from '@/components/Shell';
import { Amount, Card, Empty, Eyebrow, Pips, Row, Seal, Skeleton, StatusChip } from '@/components/ui';
import { YearLattice } from '@/components/YearLattice';
import { api, type DuesMine, type BuildingSummary, type Expense, type LatticeMonth, type LobbyMine, type Poll, type Statement } from '@/lib/api';
import { faDigits, jalaliDate, periodLabel, toman, tomanCompact } from '@/lib/format';
import { useSession } from '@/lib/session';

/** OA-01 Home: my statement, the building's funds, recent spend, the named account manager. */
export default function HomePage() {const {buildingId,unit}=useSession();return <Dashboard key={buildingId+'-'+unit?.id}/>}
function Dashboard(){
 const [reports,setReports]=useState(false);
  const { me, loading, buildingId, unit, isStaff, crewOnly, atDesk, signOut } = useSession();
  const router = useRouter();
  const base = buildingId && unit ? `/buildings/${buildingId}` : null;
  const duesRead = useDashboardRead<DuesMine>(base && base + '/dues/mine');
  const lobbyRead = useDashboardRead<LobbyMine>(base && base + '/lobby/mine');
  const pollsRead = useDashboardRead<Poll[]>(base && base + '/polls');
  const account = duesRead.data;
  const lobby = lobbyRead.data;
  const polls = pollsRead.data?.filter(p => p.can.vote) ?? [];
  const balance=account?.units.find(x=>x.id===unit?.id)?.owedRial;
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [statements, setStatements] = useState<Statement[] | null>(null);
  const [lattice, setLattice] = useState<LatticeMonth[] | null>(null);
  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // the lobby and technicians have no bills here: their app opens on their work
  useEffect(() => { if (!loading && crewOnly) router.replace(atDesk ? '/lobby' : '/console/requests'); }, [loading, crewOnly, atDesk, router]);
  useEffect(() => {
    if (!buildingId || crewOnly) return;
    Promise.all([
      api<BuildingSummary>(`/buildings/${buildingId}`),
      api<Statement[]>('/statements')]).then(([s,st])=>{setSummary(s);setStatements(st)}).catch(e=>setError(e.message));
 },[buildingId,crewOnly]);
 useEffect(()=>{
 if(!reports||!buildingId)return;
 Promise.all([
      api<{ months: LatticeMonth[] }>(`/buildings/${buildingId}/periods`),
      api<Expense[]>(`/buildings/${buildingId}/expenses`),
    ])
      .then(([l, ex]) => { setLattice(l.months); setExpenses(ex.slice(0, 3)); })
      .catch((e) => setError(e.message));
  }, [buildingId,reports]);

  if (loading || !me) return <main className="screen"><Skeleton h={56} /><Skeleton h={180} /><Skeleton h={140} /></main>;
  const mine = statements?.find((s) => s.unit.id === unit?.id) ?? null;

  return (
    <>
      <TopBar title={summary?.name ?? '…'} sub={unit ? `واحد ${faDigits(unit.number)} · ${me.displayName??""}` : me.displayName ?? undefined} />
      <main className="screen">
        {duesRead.failed && <Retry message="دریافت مانده واحد ممکن نشد." retry={duesRead.retry} />}
        {lobbyRead.failed && <Retry message="دریافت وضعیت لابی ممکن نشد." retry={lobbyRead.retry} />}
        {pollsRead.failed && <Retry message="دریافت نظرسنجی‌ها ممکن نشد." retry={pollsRead.retry} />}
        {error ? <Retry message={error} retry={() => window.location.reload()} /> : null}

        {unit&&<Card className="royal">
          <span className="lbl cardh">حساب امروز واحد {faDigits(unit.number)}</span>
          <strong style={{fontSize:'1.65rem'}}>{balance==null?'مانده را در حساب واحد بررسی کنید':BigInt(balance)===0n?'تسویه':(BigInt(balance)>0n?'بدهی ':'اعتبار ')+toman(balance.replace(/^-/,''))+' تومان'}</strong>
          <p className="lbl">پس از واریز به حساب ساختمان، رسید را ثبت کنید. تا تأیید حسابدار، مبلغ از بدهی کم نمی‌شود.</p>
          <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
            <Link className="btn" href="/dues">مانده و ثبت رسید</Link>
            
            <div className="quick-links">
              <Link href="/requests/new">درخواست تازه</Link>
              <Link href="/booking">رزرو تالار</Link>
              <Link href="/statements">صورت‌حساب‌ها</Link>
            </div>
          </div>
        </Card>}
        <Link className="btn sec" href="/support">ارسال و پیگیری تیکت</Link>
        {/* StatementCard */}
        {statements === null ? error ? null : <Skeleton h={190} /> : mine ? (
          <Card className="royal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="lbl cardh">آخرین صورت‌حساب واحد {mine.period.label}</span>
              <StatusChip status={mine.status} />
            </div>
            <span className="lbl">مبلغ اولیهٔ صورت‌حساب</span>
            <Amount rial={mine.amountRial} size="title" />
            {summary?.latestClosed && summary.latestClosed.year*12+summary.latestClosed.month > mine.period.year*12+mine.period.month && <p className="lbl">آخرین دورهٔ بسته‌شدهٔ ساختمان {periodLabel(summary.latestClosed.year, summary.latestClosed.month)} است. برای این واحد صورت‌حساب جدیدتری نمایش داده نشده است.</p>}
            <span className="lbl">مهلت پرداخت: {jalaliDate(mine.dueDate)}</span>
            {mine.status !== 'PAID' ? <Link className="btn" href={`/statements/${mine.id}`}>مشاهدهٔ مانده و گزارش واریز</Link> : <Link className="btn sec" href={`/statements/${mine.id}`}>مشاهده‌ی صورت‌حساب</Link>}
            <Link className="lbl" href="/dues">حساب واحد: گزارش واریز و گواهی عدم بدهی ←</Link>
            <Seal color={mine.status === 'PAID' ? 'emerald' : 'ruby'} label={mine.status === 'PAID' ? 'پرداخت شد' : 'بسته شد'} text={`بسته‌شده توسط حسابدار${mine.period.closedAt ? ' · ' + jalaliDate(mine.period.closedAt) : ''}`} />
          </Card>
        ) : (
          <Card><Empty text={summary?.openPeriod ? `اولین صورت‌حساب پس از بستن ${periodLabel(summary.openPeriod.year, summary.openPeriod.month)} منتشر می‌شود.` : 'هنوز صورت‌حسابی منتشر نشده است.'} /></Card>
        )}

        {/* a poll waiting for this person's vote */}
        {polls.map((p) => (
          <Link key={p.id} href={`/polls/${p.id}`} className="card lobby-card hot">
            <Eyebrow brand="رأی">رأی‌گیری باز</Eyebrow>
            <b>{p.title}</b>
            <span className="lbl">{faDigits(p.votedUnits)} از {faDigits(p.eligibleUnits)} واحد رأی داده‌اند · رأی شما هنوز ثبت نشده</span>
          </Link>
        ))}

        {/* «لابی من» */}
        {lobby && lobby.units.length ? (() => {
          const asking = lobby.visits.filter((v) => v.status === 'ASKING');
          const waiting = lobby.packages.filter((p) => p.status === 'WAITING');
          const coming = lobby.visits.filter((v) => v.status === 'EXPECTED');
          return (
            <Link href="/concierge" className={`card lobby-card ${asking.length ? 'hot' : ''}`}>
              <Eyebrow brand="لابی">لابی من</Eyebrow>
              {asking.length ? <b className="hot-t">{asking[0].name} در لابی منتظر شماست · جواب دهید</b> : null}
              <div className="lobby-nums">
                <span><b>{faDigits(waiting.length)}</b><small>مرسوله در لابی</small></span>
                <span><b>{faDigits(coming.length)}</b><small>مهمان در راه</small></span>
                <span><b>{faDigits(lobby.passes.length)}</b><small>مهمان همیشگی</small></span>
              </div>
            </Link>
          );
        })() : null}

        {unit && <details className="hub"><summary>پارکینگ، بازسازی و کلید</summary>
        <Link href="/parking" className="card lobby-card">
            <Eyebrow brand="پارکینگ">پارکینگ</Eyebrow>
            <span className="lbl">خودروهای واحد، جای مهمان، و «خودرویی راهم را بسته»</span>
          </Link>

          <Link href="/renovation" className="card lobby-card">
            <Eyebrow brand="بازسازی">مجوز بازسازی</Eyebrow>
            <span className="lbl">درخواست بازسازی واحد، شرط‌های مدیر و روزهای کار</span>
          </Link>

          <Link href="/keys" className="card lobby-card">
            <Eyebrow brand="کلید">کلید امانتی</Eyebrow>
            <span className="lbl">کلید را برای نظافت، مهمان یا تعمیرکار به لابی بسپارید؛ با کد تحویل داده می‌شود</span>
          </Link>
        </details>}
        <details className="hub" onToggle={e=>{if(e.currentTarget.open)setReports(true)}}><summary>گزارش مالی و هزینه‌های ساختمان</summary>
        {/* Building finance */}
        {summary ? (
          <Card>
            <Eyebrow brand="حیاط">مالی ساختمان</Eyebrow>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'grid', gap: 2 }}>
                <b style={{ fontSize: '1.25rem' }} className="num">{tomanCompact(summary.funds.OPERATING)} تومان</b>
                <small className="lbl">صندوق جاری · حساب جداگانه‌ی ساختمان{summary.bankName ? ` · ${summary.bankName}` : ''}</small>
              </div>
              {lattice ? <YearLattice mini months={lattice} year={lattice[0]?.year ?? 1405} /> : null}
            </div>
            {summary.latestClosed ? <span className="lbl">آخرین بستن ماه: {periodLabel(summary.latestClosed.year, summary.latestClosed.month)}{summary.collectionPct !== null ? ` · وصول ${faDigits(summary.collectionPct)}٪` : ''}</span> : null}
            <Link className="btn sec" href="/building">مشاهده‌ی مالی ساختمان</Link>
          </Card>
        ) : error ? null : <Skeleton h={160} />}

        {/* Recent expenses */}
        <Card>
          <span className="lbl cardh">هزینه‌های اخیر</span>
          <div className="list">
            {expenses === null ? error ? null : <Skeleton h={56} n={3} /> : expenses.length === 0 ? <Empty text="هنوز هزینه‌ای ثبت نشده است." /> : expenses.map((e) => (
              <Row key={e.id} onClick={() => router.push(`/console/expenses/${e.id}`)} title={e.title} sub={`${faDigits(e.evidence.length)} سند${e.vendor ? ' · ' + e.vendor : ''}`} trailing={<><Amount rial={e.amountRial} size="table" /><Pips required={e.policy.required} received={e.policy.received} /></>} />
            ))}
          </div>
          {isStaff ? <Link className="btn sec" href="/console">صندوق تأیید</Link> : null}
        </Card>

        </details>
        <button className="btn sec" type="button" onClick={() => void signOut()}>خروج از حساب</button>
      </main>
    </>
  );
}
