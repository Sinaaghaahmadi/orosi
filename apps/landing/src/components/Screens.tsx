import { useTranslations } from 'next-intl';
import { MedallionMini } from './Medallion';

function Seal({ text }: { text: string }) {
  return (
    <div className="s-seal">
      <svg viewBox="-21 -21 42 42" aria-hidden="true"><circle r="19" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="-6" y="-6" width="12" height="12" fill="currentColor" /></svg>
      <span>{text}</span>
    </div>
  );
}

/** OA-05 Statement detail */
export function ScreenStatement() {
  const t = useTranslations('fx');
  return (
    <>
      <div className="s-top"><span className="t">{t('stmtAban')}</span><span className="chip info u">{t('due')}</span></div>
      <div className="s-body">
        <div className="s-hero num">{t('amt')}</div>
        <span style={{ color: 'var(--text2)', fontSize: '.9em' }}>{t('dueDate')}</span>
        <div className="s-row"><div className="grow"><span>{t('li1')}</span><small>{t('li1s')}</small></div><span className="amt">{t('li1a')}</span><span className="ev"><i /><i /></span></div>
        <div className="s-row"><div className="grow"><span>{t('li2')}</span><small>{t('li2s')}</small></div><span className="amt">{t('li2a')}</span><span className="ev"><i /></span></div>
        <div className="s-row"><div className="grow"><span>{t('li3')}</span><small>{t('li3s')}</small></div><span className="amt">{t('li3a')}</span><span className="ev"><i /></span></div>
        <Seal text={t('closedBy')} />
        <span className="s-btn">{t('payBtn')}</span>
        <span className="s-btn sec">{t('askLine')}</span>
      </div>
    </>
  );
}

/** OA-08 Payment result */
export function ScreenPayment() {
  const t = useTranslations('fx');
  return (
    <>
      <div className="s-top"><span className="t">{t('payTitle')}</span></div>
      <div className="s-body" style={{ alignContent: 'center', justifyItems: 'center', textAlign: 'center', gap: 12 }}>
        <div className="check" aria-hidden="true">✓</div>
        <b style={{ fontSize: '1.15em' }}>{t('payOk')}</b>
        <div className="s-hero num">{t('amt')}</div>
        <div style={{ display: 'grid', gap: 2, color: 'var(--text2)' }}><span>{t('payTo')}</span><span>{t('payTime')}</span><span className="ltr">84219307</span></div>
        <span className="s-btn sec" style={{ width: '100%' }}>{t('viewLedger')}</span>
      </div>
    </>
  );
}

/** BD-02 Expense approval */
export function ScreenApproval() {
  const t = useTranslations('fx');
  return (
    <>
      <div className="s-top"><span className="t">{t('apprTitle')}</span><span className="chip warn u">{t('appr')}</span></div>
      <div className="s-body">
        <div className="s-card"><span className="lbl">{t('expTitle')}</span><div className="s-hero num" style={{ fontSize: '1.4em' }}>{t('expAmt')}</div><span className="lbl">{t('evidence')}</span><div className="ev" style={{ marginTop: 2 }}><i style={{ width: 30, height: 38 }} /><i style={{ width: 30, height: 38 }} /><i style={{ width: 30, height: 38 }} /></div></div>
        <div className="s-card"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="pips"><i className="f" /><i /></span><b>{t('appr')}</b></div><small className="lbl">{t('firstAppr')}</small><small className="lbl">{t('knot')}</small></div>
        <span className="s-btn">{t('approveBtn')}</span>
        <span className="s-btn sec">{t('rejectBtn')}</span>
        <small style={{ color: 'var(--text2)', fontSize: '.88em' }}>{t('makerNote')}</small>
      </div>
    </>
  );
}

/** OA-23 Service request */
export function ScreenService() {
  const t = useTranslations('fx');
  return (
    <>
      <div className="s-top"><span className="t">{t('svcTitle')}</span><span className="u ltr">S-2048</span></div>
      <div className="s-body">
        <div className="sla"><span>{t('slaAt')}</span></div>
        <div className="s-row"><div className="grow"><span>{t('assignee')}</span><small>{t('assigneeS')}</small></div></div>
        <div className="tl"><div><b>{t('t1')}</b><small>{t('t1s')}</small></div><div><b>{t('t2')}</b><small>{t('t2s')}</small></div><div><b>{t('t3')}</b><small>{t('t3s')}</small></div></div>
        <span className="s-btn sec">{t('svcAsk')}</span>
      </div>
    </>
  );
}

/** OA-18 Vote */
export function ScreenVote() {
  const t = useTranslations('fx');
  return (
    <>
      <div className="s-top"><span className="t">{t('voteTitle')}</span><span className="chip info u">{t('voteOpen')}</span></div>
      <div className="s-body">
        <b>{t('voteQ')}</b>
        <div className="radio"><i /><span>{t('yes')}</span></div>
        <div className="radio"><i /><span>{t('no')}</span></div>
        <div className="radio" style={{ border: 0 }}><i /><span>{t('abstain')}</span></div>
        <div className="s-row"><div className="grow"><span>{t('weight')}</span></div><span className="amt">{t('weightV')}</span></div>
        <div className="s-row"><div className="grow"><span>{t('deadline')}</span><small>{t('deadlineV')}</small></div></div>
        <div className="s-row"><div className="grow"><span>{t('particSoFar')}</span></div><span className="amt">{t('particSoFarV')}</span></div>
        <span className="s-btn">{t('castVote')}</span>
      </div>
    </>
  );
}

/** OA-10 Building finance, FIRST-VIEW (Orosi Hour) */
export function ScreenFirstView() {
  const t = useTranslations('fx');
  return (
    <>
      <div className="s-top"><MedallionMini /><span className="t">{t('bldg')}</span><span className="u">{t('unit')}</span></div>
      <div className="s-body">
        <div className="s-card">
          <b style={{ fontSize: '1.25em', fontWeight: 600 }}>{t('lightAzar')}</b>
          <span className="lbl">{t('lightAzarS')}</span>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
            <span className="lbl">{t('yearLat')}</span>
            <div className="mini-lat" aria-hidden="true"><i className="c" /><i className="c" /><i className="c" /><i className="c" /><i className="c" /><i className="c" /><i className="c" /><i className="c" /><i className="l" /><i className="o" /><i className="f" /><i className="f" /></div>
          </div>
        </div>
        <span className="lbl" style={{ color: 'var(--text2)' }}>{t('panesL')}</span>
        <div className="s-panes"><div><b>{t('p1')}</b><small>{t('p1l')}</small></div><div><b>{t('p2')}</b><small>{t('p2l')}</small></div><div><b>{t('p3')}</b><small>{t('p3l')}</small></div></div>
        <Seal text={t('sealAzar')} />
      </div>
      <div className="s-tab"><span><b /><em>{t('tabHome')}</em></span><span><b /><em>{t('tabStmt')}</em></span><span className="mid"><b /><em>{t('tabAi')}</em></span><span className="on"><b /><em>{t('tabBldg')}</em></span><span><b /><em>{t('tabSvc')}</em></span></div>
    </>
  );
}

export const MONTH_SCREENS = [ScreenStatement, ScreenPayment, ScreenApproval, ScreenService, ScreenVote, ScreenFirstView];
export const MONTH_IDS = ['OA-05', 'OA-08', 'BD-02', 'OA-23', 'OA-18', 'OA-10'];
