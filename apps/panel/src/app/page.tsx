'use client';
import './access.css';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useRef, type FormEvent } from 'react';
import { Theme } from '@/components/Theme';
import { api, ApiError, type Me } from '@/lib/api';
import { type Door, DOORS, doorOf, landingFor } from '@/lib/doors';
import { faDigits } from '@/lib/format';

const DEMO = process.env.NEXT_PUBLIC_DEMO === 'true';
const DEMO_CODE = process.env.NEXT_PUBLIC_DEMO_CODE ?? '123456';
const DEMO_PHONES: { door: Door; role: string; phone: string }[] = [
  { door: 'home', role: 'مالک واحد ۱۲۰۴', phone: '09120000001' },
  { door: 'home', role: 'مستأجر الماس · A-۰۱۰۴', phone: '09994210104' },
  { door: 'office', role: 'مدیر ساختمان', phone: '09120000002' },
  { door: 'office', role: 'حسابدار', phone: '09120000003' },
  { door: 'office', role: 'هیئت‌مدیره', phone: '09120000004' },
  { door: 'office', role: 'ادمین ساختمان‌های نمونه', phone: '09990000001' },
  { door: 'desk', role: 'لابی‌من الماس', phone: '09994000010' },
  { door: 'crew', role: 'تکنسین الماس', phone: '09994000018' },
];
function digits(value:string) {
  return value.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16));
}
const KEY = 'orosi:door';

/** SY-03 / SY-04: four doors, one sign-in. Phone → one-time code; accounts exist only through an invite. */
export default function SignIn() {
  const router = useRouter();
  const [door, setDoor] = useState<Door>('home');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [blurred,setBlurred]=useState(false);
  const normalized=digits(phone).replace(/[\s-]/g,'').replace(/^(?:\+98|0098)(?=9)/,'0');
  const valid=/^09\d{9}$/.test(normalized);
  const invalid=!!phone && !valid && (blurred || normalized.length>=11);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoEligible, setDemoEligible] = useState(false);
  const [ttl, setTtl] = useState(120);
  const codeInput = useRef<HTMLInputElement>(null);
  const [retryAt, setRetryAt] = useState(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  // a lobby tablet or a technician's phone opens at its own door next time
  useEffect(() => { const saved = doorOf(localStorage.getItem(KEY)); if (saved !== 'home') queueMicrotask(() => setDoor(saved)); }, []);
  const pick = (d: Door) => { setDoor(d); setError(null); try { localStorage.setItem(KEY, d); } catch { /* private mode */ } };
  const d = DOORS.find((x) => x.key === door)!;

  const request = async () => {
    if (!valid || busy || (step === 'code' && seconds)) return; setBusy(true); setError(null);
    try {
      const r = await api<{ sent: true; retryAfterSeconds?: number; ttlSeconds: number; demo: boolean }>('/auth/otp/request', { json: { phone:normalized } });
      const delay = r.retryAfterSeconds ?? 30;
      setSeconds(delay);
      setRetryAt(Date.now() + delay * 1000);
      setCode('');
      codeInput.current?.focus();
      setDemoEligible(r.demo); setTtl(r.ttlSeconds); setStep('code');
    } catch (err) { setError(err instanceof ApiError ? err.message : 'ارتباط با سرور برقرار نشد'); }
    finally { setBusy(false); }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api('/auth/otp/verify', { json: { phone:normalized, code:digits(code) } });
      const me = await api<Me>('/auth/me').catch(() => null);
      router.replace(me ? landingFor(door, me).to : '/home');
    } catch (err) { setError(err instanceof ApiError ? err.message : 'ارتباط با سرور برقرار نشد'); setBusy(false); }
  };

  return (
    <main className={`signin access door-${door}`}>
      <div className="window-intro">
        <h1>اُرُسی</h1><p>{process.env.NEXT_PUBLIC_OROSI_LAB==='yes'?'محیط آزمایشی · فقط اطلاعات نمونه':'مدیریت ساختمان'}</p><Theme />
      </div>
      <div className="access-body">
      {step==='phone' && <strong>با کدام نقش وارد می‌شوید؟</strong>}

      {step === 'phone' ? (
        <div className="doors" role="tablist" aria-label="از کدام در وارد می‌شوید؟">
          {DOORS.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={door === x.key} className={`door d-${x.key}`} onClick={() => pick(x.key)} tabIndex={door===x.key?0:-1}
              onKeyDown={e=>{
                if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
                e.preventDefault();
                const offset=e.key==='ArrowLeft'?1:e.key==='ArrowRight'?-1:2;
                const index=(DOORS.indexOf(x)+offset+DOORS.length)%DOORS.length;
                pick(DOORS[index]!.key);
                e.currentTarget.parentElement?.querySelectorAll('button')[index]?.focus();
              }}>
              <b>{x.fa}</b><small>{x.who}</small>
            </button>
          ))}
        </div>
      ) : null}

      {step === 'phone' ? (
        <form onSubmit={e => { e.preventDefault(); void request(); }}>
          <p className="doortag">{d.tag}</p>
          <div className="field ltr">
            <label htmlFor="phone" style={{ textAlign: 'start', direction: 'rtl' }}>شماره‌ی همراه</label>
            <input id="phone" name="phone" readOnly={busy} type="tel" inputMode="tel" autoComplete="tel" placeholder="0912 345 6789" value={phone} aria-describedby="phone-hint" aria-invalid={invalid} onBlur={()=>setBlurred(true)} onChange={(e) => {setPhone(e.target.value); setError(null);}} required />
            <span id="phone-hint" aria-live="polite" className="hint" style={{ direction: 'rtl', textAlign: 'start' }}>{invalid?'شمارهٔ همراه باید ۱۱ رقم باشد و با ۰۹ شروع شود.':d.hint}</span>
          </div>
          {error ? <div className="banner crit" role="alert">{error}</div> : null}
          <button className="btn" type="submit" disabled={busy || !valid}>{busy ? 'در حال ارسال…' : 'دریافت کد ورود'}</button>
          {DEMO ? (
            <div className="banner" role="note" style={{ direction: 'rtl', textAlign: 'start' }}>
              <strong>نسخه‌ی نمایشی.</strong> یکی از نقش‌ها را انتخاب کنید؛ کد ورود حساب‌های نمایشی مجاز <bdi dir="ltr">{faDigits(DEMO_CODE)}</bdi> است.
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {DEMO_PHONES.filter((x) => x.door === door).map((x) => (
                  <button key={x.phone} type="button" className="btn sec" style={{ height: 36, paddingInline: 12, fontSize: '.875rem' }} onClick={() => setPhone(x.phone)}>{x.role}</button>
                ))}
              </div>
            </div>
          ) : null}
        </form>
      ) : (
        <form onSubmit={verify}>
          <p className="doortag">ورود از در «{d.fa}»</p>
          <div className="field ltr otp">
            <label htmlFor="code" style={{ textAlign: 'start', direction: 'rtl' }}>کد ورود</label>
            <input ref={codeInput} id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
            <span className="hint" style={{ direction: 'rtl', textAlign: 'start' }}>{DEMO && demoEligible ? <>نسخه‌ی نمایشی: کد <bdi dir="ltr">{faDigits(DEMO_CODE)}</bdi> را وارد کنید.</> : <>کد به شماره‌ی <bdi dir="ltr">{phone}</bdi> پیامک شد و {faDigits(Math.round(ttl / 60))} دقیقه معتبر است.</>}</span>
          </div>
          {error ? <div className="banner crit" role="alert">{error}</div> : null}
          <button className="btn" type="submit" disabled={busy || code.trim().length < 4}>{busy ? 'در حال بررسی…' : 'ورود'}</button>
          <div className="code-actions">
          <button className="btn sec" type="button" disabled={busy || seconds > 0} onClick={request}>
            {seconds > 0 ? `ارسال مجدد تا ${faDigits(seconds)} ثانیه` : 'ارسال مجدد کد'}
          </button>
          <button className="btn sec" type="button" disabled={busy} onClick={() => { setStep('phone'); setCode(''); setError(null); }}>تغییر شماره</button>
          </div>
        </form>
      )}
      <a href="/app/platform" className="platform-link">ورود مستقل مدیر کل اُرُسی</a>
      </div>
    </main>
  );
}
