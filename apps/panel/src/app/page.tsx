'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { GLASS, GlassWindow } from '@/components/Emblem';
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
const KEY = 'orosi:door';

/** SY-03 / SY-04: four doors, one sign-in. Phone → one-time code; accounts exist only through an invite. */
export default function SignIn() {
  const router = useRouter();
  const [door, setDoor] = useState<Door>('home');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoEligible, setDemoEligible] = useState(false);
  const [ttl, setTtl] = useState(120);
  // a lobby tablet or a technician's phone opens at its own door next time
  useEffect(() => { const saved = doorOf(localStorage.getItem(KEY)); if (saved !== 'home') queueMicrotask(() => setDoor(saved)); }, []);
  const pick = (d: Door) => { setDoor(d); setError(null); try { localStorage.setItem(KEY, d); } catch { /* private mode */ } };
  const d = DOORS.find((x) => x.key === door)!;

  const request = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api<{ sent: true; ttlSeconds: number; demo: boolean }>('/auth/otp/request', { json: { phone } });
      setDemoEligible(r.demo); setTtl(r.ttlSeconds); setStep('code');
    } catch (err) { setError(err instanceof ApiError ? err.message : 'ارتباط با سرور برقرار نشد'); }
    finally { setBusy(false); }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api('/auth/otp/verify', { json: { phone, code } });
      const me = await api<Me>('/auth/me').catch(() => null);
      router.replace(me ? landingFor(door, me).to : '/home');
    } catch (err) { setError(err instanceof ApiError ? err.message : 'ارتباط با سرور برقرار نشد'); setBusy(false); }
  };

  return (
    <main className={`signin door-${door}`}>
      <GlassWindow className="med" glass={GLASS[door]} />
      <div><h1 className="wordmark">اُرُسی</h1><p className="tag">{d.fa === 'ساکنان' ? 'هر ریال، روشن.' : d.fa}</p></div>

      {step === 'phone' ? (
        <div className="doors" role="tablist" aria-label="از کدام در وارد می‌شوید؟">
          {DOORS.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={door === x.key} className={`door d-${x.key}`} onClick={() => pick(x.key)}>
              <b>{x.fa}</b><small>{x.who}</small>
            </button>
          ))}
        </div>
      ) : null}

      {step === 'phone' ? (
        <form onSubmit={request}>
          <p className="doortag">{d.tag}</p>
          <div className="field ltr">
            <label htmlFor="phone" style={{ textAlign: 'start', direction: 'rtl' }}>شماره‌ی همراه</label>
            <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0912 345 6789" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            <span className="hint" style={{ direction: 'rtl', textAlign: 'start' }}>{d.hint}</span>
          </div>
          {error ? <div className="banner crit" role="alert">{error}</div> : null}
          <button className="btn" type="submit" disabled={busy || phone.trim().length < 10}>{busy ? 'در حال ارسال…' : 'دریافت کد ورود'}</button>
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
            <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
            <span className="hint" style={{ direction: 'rtl', textAlign: 'start' }}>{DEMO && demoEligible ? <>نسخه‌ی نمایشی: کد <bdi dir="ltr">{faDigits(DEMO_CODE)}</bdi> را وارد کنید.</> : <>کد به شماره‌ی <bdi dir="ltr">{phone}</bdi> پیامک شد و {faDigits(Math.round(ttl / 60))} دقیقه معتبر است.</>}</span>
          </div>
          {error ? <div className="banner crit" role="alert">{error}</div> : null}
          <button className="btn" type="submit" disabled={busy || code.trim().length < 4}>{busy ? 'در حال بررسی…' : 'ورود'}</button>
          <button className="btn sec" type="button" onClick={() => { setStep('phone'); setCode(''); setError(null); }}>تغییر شماره</button>
        </form>
      )}
      <a href="/app/platform" className="btn sec">ورود مستقل مدیر کل اُرُسی</a>
    </main>
  );
}
