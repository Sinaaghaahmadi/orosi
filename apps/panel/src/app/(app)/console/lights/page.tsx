'use client';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Amount, Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { faDigits, jalaliDate, ROLE_FA } from '@/lib/format';
import { type LightUnit, type Lights, OCC_FA, PAY, type PayLight, type Presence, PRESENCE } from '@/lib/lights';
import { ago } from '@/lib/lobby';
import { useSession } from '@/lib/session';

/** LT-01 The building at night: every unit a window with two lamps, who is there and whether it has paid. */
export default function LightsPage() {
  return <StaffGate roles={['MANAGER', 'ACCOUNTANT', 'BOARD']} title="چراغ‌های ساختمان"><Board /></StaffGate>;
}

type Focus = { kind: 'presence'; v: Presence } | { kind: 'pay'; v: PayLight } | null;
const P_ORDER: Presence[] = ['active', 'joined', 'invited', 'none'];
const $_ORDER: PayLight[] = ['paid', 'pending', 'due', 'overdue', 'none'];

function Board() {
  const { buildingId, roles } = useSession();
  const manager = roles.includes('MANAGER') || roles.includes('ADMIN');
  const [data, setData] = useState<Lights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => { if (buildingId) api<Lights>(`/buildings/${buildingId}/lights`).then(setData).catch((e) => setError(e.message)); }, [buildingId]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);

  const floors = useMemo(() => {
    const m = new Map<number, LightUnit[]>();
    for (const u of data?.units ?? []) m.set(u.floor, [...(m.get(u.floor) ?? []), u]);
    return [...m.entries()].sort((a, b) => b[0] - a[0]);
  }, [data]);
  const lit = (u: LightUnit) => !focus || (focus.kind === 'presence' ? u.presence === focus.v : u.pay === focus.v);
  const toggle = (f: NonNullable<Focus>) => setFocus((cur) => (cur && cur.kind === f.kind && cur.v === f.v ? null : f));
  const sel = data?.units.find((u) => u.id === open) ?? null;
  // the facade can be taller than the phone: bring the opened unit's card into view
  useEffect(() => { if (open) document.getElementById('unit-detail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [open]);
  const total = data?.units.length ?? 0;

  return (
    <>
      <TopBar title="چراغ‌های ساختمان" sub={data ? `${faDigits(total)} واحد · به‌روز ${ago(data.at)}` : undefined} back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {!data ? <Skeleton h={320} /> : total === 0 ? <Card><Empty text="ساختمان هنوز واحدی ندارد." /></Card> : (
          <>
            <Card className="legend">
              <span className="lbl">چراغ راست: <b>حضور</b> · چراغ چپ: <b>پرداخت</b>. روی هر وضعیت بزنید تا فقط همان‌ها روشن بمانند.</span>
              <div className="lamps" role="group" aria-label="حضور">
                {P_ORDER.map((p) => (
                  <button key={p} type="button" className="lampkey" aria-pressed={focus?.kind === 'presence' && focus.v === p} onClick={() => toggle({ kind: 'presence', v: p })} title={PRESENCE[p].hint}>
                    <i className={`lamp p-${p}`} aria-hidden="true" />{PRESENCE[p].fa}<b>{faDigits(data.presence[p] ?? 0)}</b>
                  </button>
                ))}
              </div>
              <div className="lamps" role="group" aria-label="پرداخت">
                {$_ORDER.map((p) => (
                  <button key={p} type="button" className="lampkey" aria-pressed={focus?.kind === 'pay' && focus.v === p} onClick={() => toggle({ kind: 'pay', v: p })} title={PAY[p].hint}>
                    <i className={`lamp m-${p}`} aria-hidden="true" />{PAY[p].fa}<b>{faDigits(data.pay[p] ?? 0)}</b>
                  </button>
                ))}
              </div>
            </Card>

            <div className="facade" aria-label="نمای ساختمان">
              {floors.map(([floor, units]) => (
                <div key={floor} className="storey">
                  <span className="fl">{floor === 0 ? 'همکف' : faDigits(floor)}</span>
                  <div className="wins">
                    {units.map((u) => (
                      <button key={u.id} type="button" className={`win ${lit(u) ? '' : 'dim'} ${open === u.id ? 'on' : ''}`} onClick={() => setOpen(open === u.id ? null : u.id)}
                        aria-label={`واحد ${faDigits(u.number)}: ${PRESENCE[u.presence].fa}، ${PAY[u.pay].fa}`} aria-expanded={open === u.id}>
                        <span className="no">{faDigits(u.number)}</span>
                        <span className="pair"><i className={`lamp p-${u.presence}`} /><i className={`lamp m-${u.pay}`} /></span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {sel ? <Detail u={sel} manager={manager} /> : <p className="lbl" style={{ textAlign: 'center' }}>روی هر پنجره بزنید تا ساکنان و وضعیت پرداختش را ببینید.</p>}
          </>
        )}
      </main>
    </>
  );
}

function Detail({ u, manager }: { u: LightUnit; manager: boolean }) {
  return (
    <Card className="royal" id="unit-detail">
      <span className="lbl cardh">واحد {faDigits(u.number)}</span>
      <span className="lbl">طبقه {u.floor === 0 ? 'همکف' : faDigits(u.floor)} · {faDigits(u.areaM2)} م² · {OCC_FA[u.occupancy]}{u.block ? ` · بلوک ${u.block}` : ''}</span>
      <dl className="kv">
        <dt><i className={`lamp p-${u.presence}`} aria-hidden="true" /> حضور</dt><dd>{PRESENCE[u.presence].fa}</dd>
        {u.people.map((p, i) => <Fragment key={i}><dt>{ROLE_FA[p.role]}</dt><dd>{p.name ?? 'بی‌نام'}</dd></Fragment>)}
        {u.lastSeenAt ? <><dt>آخرین سر زدن</dt><dd>{ago(u.lastSeenAt)}</dd></> : null}
        {u.invites ? <><dt>دعوت باز</dt><dd>{faDigits(u.invites)}</dd></> : null}
        <dt><i className={`lamp m-${u.pay}`} aria-hidden="true" /> پرداخت</dt><dd>{PAY[u.pay].fa}</dd>
        {u.overdue ? <><dt>بدهی سررسیدگذشته{u.overdue.since ? ` از ${jalaliDate(u.overdue.since)}` : ''}</dt><dd><Amount rial={u.overdue.amountRial} size="table" /></dd></> : null}
        {u.latest ? <><dt>آخرین صورت‌حساب (مهلت {jalaliDate(u.latest.dueDate)})</dt><dd><Amount rial={u.latest.amountRial} size="table" /></dd></> : null}
      </dl>
      <span className="lbl">{PRESENCE[u.presence].hint}. {PAY[u.pay].hint}.</span>
      <div className="grid2">
        {u.pendingReports ? <Link className="btn sec" href="/console/payments">بررسی واریز</Link> : null}
        {manager && (u.presence === 'none' || u.presence === 'invited') ? <Link className="btn sec" href="/console/invites">دعوت ساکن</Link> : null}
        <Link className="btn sec" href="/console/units">واحدها و افراد</Link>
      </div>
    </Card>
  );
}
