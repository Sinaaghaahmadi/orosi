'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { faDigits } from '@/lib/format';

const DEMO = process.env.NEXT_PUBLIC_DEMO === 'true';
const DEMO_CODE = process.env.NEXT_PUBLIC_DEMO_CODE ?? '123456';
const DEMO_PHONES: { role: string; phone: string }[] = [
  { role: 'مالک واحد ۱۲۰۴', phone: '09120000001' },
  { role: 'مدیر ساختمان', phone: '09120000002' },
  { role: 'حسابدار', phone: '09120000003' },
  { role: 'هیئت‌مدیره', phone: '09120000004' },
  { role: 'ادمین ارسی', phone: '09120000009' },
];

/** SY-03 / SY-04: phone → one-time code. Accounts exist only through an invite. */
export default function SignIn() {
  const router = useRouter();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ttl, setTtl] = useState(120);

  const request = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api<{ sent: true; ttlSeconds: number }>('/auth/otp/request', { json: { phone } });
      setTtl(r.ttlSeconds); setStep('code');
    } catch (err) { setError(err instanceof ApiError ? err.message : 'ارتباط با سرور برقرار نشد'); }
    finally { setBusy(false); }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api('/auth/otp/verify', { json: { phone, code } });
      router.replace('/home');
    } catch (err) { setError(err instanceof ApiError ? err.message : 'ارتباط با سرور برقرار نشد'); }
    finally { setBusy(false); }
  };

  return (
    <main className="signin">
      <svg className="med" viewBox="-21 -21 42 42" aria-hidden="true">
        <circle r="19" fill="none" stroke="currentColor" strokeWidth="2" />
        <g stroke="currentColor" strokeWidth="1.5" fill="none"><line x1="-6" y1="-17" x2="-6" y2="17" /><line x1="6" y1="-17" x2="6" y2="17" /><line x1="-17" y1="-6" x2="17" y2="-6" /><line x1="-17" y1="6" x2="17" y2="6" /></g>
        <rect className="m-pane" x="-6" y="-6" width="12" height="12" />
        <g fill="currentColor"><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 -6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(-6 6) rotate(45)" /><rect x="-1.5" y="-1.5" width="3" height="3" transform="translate(6 6) rotate(45)" /></g>
      </svg>
      <div><h1>اُرُسی</h1><p className="tag">هر ریال، روشن.</p></div>

      {step === 'phone' ? (
        <form onSubmit={request}>
          <div className="field ltr">
            <label htmlFor="phone" style={{ textAlign: 'start', direction: 'rtl' }}>شماره‌ی همراه</label>
            <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0912 345 6789" value={phone} onChange={(e) => setPhone(e.target.value)} required autoFocus />
            <span className="hint" style={{ direction: 'rtl', textAlign: 'start' }}>ورود فقط با شماره‌ای که ساختمان برای شما ثبت کرده است.</span>
          </div>
          {error ? <div className="banner crit" role="alert">{error}</div> : null}
          <button className="btn" type="submit" disabled={busy || phone.trim().length < 10}>{busy ? 'در حال ارسال…' : 'دریافت کد ورود'}</button>
          <p className="ostad">روش‌های دیگر ورود (passkey، ایمیل) در نسخه‌ی بعد.</p>
          {DEMO ? (
            <div className="banner" role="note" style={{ direction: 'rtl', textAlign: 'start' }}>
              <strong>نسخه‌ی نمایشی.</strong> یکی از نقش‌ها را انتخاب کنید؛ کد ورود برای همه <bdi dir="ltr">{faDigits(DEMO_CODE)}</bdi> است.
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {DEMO_PHONES.map((d) => (
                  <button key={d.phone} type="button" className="btn sec" style={{ height: 36, paddingInline: 12, fontSize: '.875rem' }} onClick={() => setPhone(d.phone)}>{d.role}</button>
                ))}
              </div>
            </div>
          ) : null}
        </form>
      ) : (
        <form onSubmit={verify}>
          <div className="field ltr otp">
            <label htmlFor="code" style={{ textAlign: 'start', direction: 'rtl' }}>کد ورود</label>
            <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
            <span className="hint" style={{ direction: 'rtl', textAlign: 'start' }}>{DEMO ? <>نسخه‌ی نمایشی: کد <bdi dir="ltr">{faDigits(DEMO_CODE)}</bdi> را وارد کنید.</> : <>کد به شماره‌ی <bdi dir="ltr">{phone}</bdi> پیامک شد و {faDigits(Math.round(ttl / 60))} دقیقه معتبر است.</>}</span>
          </div>
          {error ? <div className="banner crit" role="alert">{error}</div> : null}
          <button className="btn" type="submit" disabled={busy || code.trim().length < 4}>{busy ? 'در حال بررسی…' : 'ورود'}</button>
          <button className="btn sec" type="button" onClick={() => { setStep('phone'); setCode(''); setError(null); }}>تغییر شماره</button>
        </form>
      )}
    </main>
  );
}
