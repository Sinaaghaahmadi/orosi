'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import { api } from '@/lib/api';
import { faDigits } from '@/lib/format';
import { useSession } from '@/lib/session';


/** Registers the service worker once (never caches /api). */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});
  }, []);
  return null;
}

const ICON = {
  home: <path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />,
  statements: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><line x1="9" y1="12" x2="15" y2="12" /><line x1="9" y1="16" x2="15" y2="16" /></>,
  requests: <><path d="M14.5 5.5a4 4 0 0 0-5.3 5.3L4 16v4h4l5.2-5.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z" /></>,
  booking: <><path d="M5 21V10a7 7 0 0 1 14 0v11" /><line x1="3" y1="21" x2="21" y2="21" /><path d="M9 21v-6a3 3 0 0 1 6 0v6" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="1" /><line x1="9.3" y1="3" x2="9.3" y2="21" /><line x1="14.7" y1="3" x2="14.7" y2="21" /><line x1="4" y1="9" x2="20" y2="9" /><line x1="4" y1="15" x2="20" y2="15" /></>,
  console: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5.5" /><path d="M9.5 12.2l1.8 1.8 3.4-3.6" /></>,
  lobby: <><path d="M4 20h16" /><path d="M6 20v-7a6 6 0 0 1 12 0v7" /><path d="M12 7V4" /><circle cx="12" cy="3.5" r=".6" /><line x1="3" y1="13" x2="21" y2="13" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
};
type Tab = { href: string; label: string; icon: React.ReactNode };

/** The bar follows the person: residents see their home and bills; the lobby and technicians open on their work. */
function tabsFor(s: { isStaff: boolean; atDesk: boolean; worker: boolean; crewOnly: boolean }): Tab[] {
  if (s.crewOnly) {
    return [
      ...(s.atDesk ? [{ href: '/lobby', label: 'لابی', icon: ICON.lobby }] : []),
      ...(s.worker ? [{ href: '/console/requests', label: 'کارها', icon: ICON.requests }] : []),
      ...(s.atDesk ? [{ href: '/console/booking', label: 'تالار', icon: ICON.booking }] : []),
      { href: '/inbox', label: 'اعلان‌ها', icon: ICON.bell },
    ];
  }
  const tabs: Tab[] = [
    { href: '/home', label: 'خانه', icon: ICON.home },
    { href: '/statements', label: 'صورت‌حساب‌ها', icon: ICON.statements },
    { href: '/requests', label: 'رسیدگی', icon: ICON.requests },
    { href: '/booking', label: 'تالار', icon: ICON.booking },
    ...(s.atDesk ? [{ href: '/lobby', label: 'لابی', icon: ICON.lobby }] : []),
    { href: '/building', label: 'ساختمان', icon: ICON.building },
    ...(s.isStaff ? [{ href: '/console', label: 'مدیریت', icon: ICON.console }] : []),
  ];
  return tabs.length > 6 ? tabs.filter((t) => t.href !== '/building') : tabs;
}

export function TabBar() {
  const pathname = usePathname();
  const session = useSession();
  const tabs = tabsFor(session);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = bar.current;
    const shell = nav?.closest<HTMLElement>('.shell');
    if (!nav || !shell || !window.ResizeObserver) return;
    const measure = () => shell.style.setProperty('--nav-height', nav.offsetHeight + 'px');
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => { observer.disconnect(); shell.style.removeProperty('--nav-height'); };
  }, []);
  return (
    <nav ref={bar} className="tabbar" aria-label="ناوبری اصلی">
      {tabs.map((t) => {
        const on = pathname === t.href || pathname.startsWith(t.href + '/');
        return (
          <Link key={t.href} href={t.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{t.icon}</svg>
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Unread count, refreshed every 30 seconds and whenever the app comes back to the front. */
export function useUnread() {
  const { buildingId } = useSession();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!buildingId) return;
    let live = true;
    const load = () => { if (document.visibilityState === 'visible') api<{ unread: number }>(`/buildings/${buildingId}/inbox/count`).then((r) => { if (live) setUnread(r.unread); }).catch(() => {}); };
    load();
    const t = setInterval(load, 30_000);
    const onVis = () => load();
    const onRead = () => load();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('orosi:inbox', onRead);
    return () => { live = false; clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('orosi:inbox', onRead); };
  }, [buildingId]);
  return unread;
}

function Bell() {
  const unread = useUnread();
  return (
    <Link href="/inbox" className="help bell" aria-label={unread ? `اعلان‌ها، ${faDigits(unread)} خوانده‌نشده` : 'اعلان‌ها'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON.bell}</svg>
      {unread ? <i className="badge" aria-hidden="true">{unread > 99 ? '۹۹+' : faDigits(unread)}</i> : null}
    </Link>
  );
}

export function PushSettings({ profile = false }: { profile?: boolean } = {}) {
  const path = usePathname();
  return profile || path.endsWith('/inbox') ? <DeviceSettings /> : null;
}

type DeviceState = 'checking' | 'active' | 'inactive' | 'blocked' | 'unsupported' | 'unavailable' | 'error';

const deviceLabels: Record<DeviceState, string> = {
  checking: 'در حال بررسی وضعیت اعلان‌ها…',
  active: 'اعلان‌های این دستگاه برای حساب شما فعال‌اند.',
  inactive: 'اعلان‌های این دستگاه برای حساب شما غیرفعال‌اند.',
  blocked: 'اجازهٔ اعلان را در تنظیمات مرورگر فعال کنید و دوباره بررسی کنید.',
  unsupported: 'اعلان در این مرورگر در دسترس نیست. صندوق پیام‌ها همیشه فعال است.',
  unavailable: 'سرویس اعلان هنوز آماده نیست. صندوق پیام‌ها همچنان فعال است.',
  error: 'وضعیت اعلان‌ها دریافت نشد.',
};

async function deviceState(): Promise<DeviceState> {
  if (!('Notification' in window) || !('PushManager' in window) || !navigator.serviceWorker) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const sw = await navigator.serviceWorker.getRegistration('/app/');
  if (!sw?.active) return 'unavailable';
  const sub = await sw.pushManager.getSubscription();
  if (!sub || Notification.permission !== 'granted') {
    const { key } = await api<{ key: string | null }>('/devices/key');
    return key ? 'inactive' : 'unavailable';
  }
  const result = await api<{ active: boolean }>('/devices/status', { json: { endpoint: sub.endpoint } });
  if (result.active) return 'active';
  const { key } = await api<{ key: string | null }>('/devices/key');
  return key ? 'inactive' : 'unavailable';
}

function DeviceSettings() {
  const [state, setState] = useState<DeviceState>('checking');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    if (busy) return;
    let current = true;
    const check = () => {
      void deviceState().then(result => { if (current) setState(result); })
        .catch(() => { if (current) setState('error'); });
    };
    check();
    window.addEventListener('focus', check);
    return () => { current = false; window.removeEventListener('focus', check); };
  }, [revision, busy]);

  async function change(enable: boolean) {
    setBusy(true);
    setMessage('');
    setState('checking');
    try {
      if (enable && await Notification.requestPermission() !== 'granted') {
        setMessage('مجوز اعلان داده نشد.');
        return;
      }
      const sw = await navigator.serviceWorker.getRegistration('/app/');
      if (!sw?.active) return;
      let sub = await sw.pushManager.getSubscription();
      if (enable && !sub) {
        const { key } = await api<{ key: string | null }>('/devices/key');
        if (!key) {
          setMessage('سرویس اعلان هنوز تنظیم نشده است.');
          return;
        }
        sub = await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      if (!sub) return;
      await api('/devices/register', { json: { endpoint: sub.endpoint, remove: !enable } });
      if (!enable) await sub.unsubscribe();
    } catch {
      setMessage('تغییر تنظیمات کامل نشد. دوباره تلاش کنید.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card pushPanel" aria-label="اعلان‌های دستگاه">
      <p role="status">{deviceLabels[state]}</p>
      {message && <p role="alert">{message}</p>}
      {state === 'active' || state === 'inactive' ? (
        <button type="button" className={state === 'active' ? 'btn sec' : 'btn'} disabled={busy} onClick={() => change(state === 'inactive')}>
          {state === 'active' ? 'غیرفعال‌سازی در این دستگاه' : 'فعال‌سازی اعلان‌ها'}
        </button>
      ) : state !== 'checking' && state !== 'unsupported' ? (
        <button type="button" className="btn sec" onClick={() => { setMessage(''); setState('checking'); refresh(n => n + 1); }}>بررسی دوباره</button>
      ) : null}
    </section>
  );
}

export function Info({text}:{text:string}){
 const ref=useRef<HTMLDialogElement>(null);
 return <><button type="button" className="infoTip" aria-label="اطلاعات بیشتر" onClick={()=>ref.current?.showModal()}><span aria-hidden="true">i</span></button>
 <dialog ref={ref} className="explain" aria-label="اطلاعات بیشتر"><p>{text}</p><button className="btn" type="button" onClick={()=>ref.current?.close()}>بستن</button></dialog></>;
}

// Remember same-app navigation only. Direct visits use the role-specific parent.
const trail:string[]=[];
export function RememberPage(){
 const path=usePathname();
 useEffect(()=>{
   if(trail.at(-1)!==path){
     if(trail.at(-2)===path)trail.pop();
     else {trail.push(path);if(trail.length>60)trail.shift()}
   }
 },[path]);
 useEffect(()=>()=>{trail.length=0},[]);
 return null;
}

export function TopBar({ title, sub, back }: { title: string; sub?: string; back?: string }) {
  const path=usePathname(),router=useRouter();
  const {crewOnly,atDesk,isStaff,unit}=useSession();
  const home=crewOnly?(atDesk?'/lobby':'/console/requests'):isStaff&&!unit?'/console':'/home';
  const parent=back==='/home'?home:back;
  useEffect(() => {
    const previous = document.title;
    const label = title && title !== '…' ? title + ' | اُرُسی' : 'اُرُسی';
    // Streamed layout metadata may arrive after the client-side page header.
    const sync = () => { if (document.title !== label) document.title = label; };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (document.title === label) document.title = previous;
    };
  }, [title, path]);
  return (
    <><header className="topbar">
      {back ? <Link href={parent||home} replace onClick={ev=>{
        if(ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;
        if(trail.at(-1)===path&&trail.length>1&&window.history.length>1){
          ev.preventDefault();router.back();
        }
      }} className="back" aria-label="بازگشت"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></Link> : <Link href="/profile" className="identity" aria-label="پروفایل من"><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/></svg></Link>}
      <div className="tt"><h1><b>{title}</b></h1>{sub&&<Info text={sub}/>}</div>
      <Bell />
      {path!=='/help'&&<Link href="/help" className="help" aria-label="راهنما"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7" /><line x1="12" y1="17" x2="12" y2="17.01" /></svg></Link>}
    </header><PushSettings /></>
  );
}
