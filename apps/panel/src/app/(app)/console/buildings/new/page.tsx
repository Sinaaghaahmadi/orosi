'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TopBar } from '@/components/Shell';
import { Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

/** AD-01 Create a building (admin). The creator becomes its admin, then adds units and invites the manager. */
export default function NewBuildingPage() {
  const router = useRouter();
  const { me, loading, refresh, setBuildingId } = useSession();
  const [sector,setSector]=useState('');
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [bankName, setBankName] = useState('');
  const [iban, setIban] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <main className="screen"><Skeleton h={56} /><Skeleton h={200} /></main>;
  // ADMIN is held per building; an admin of any building may create a new one
  const isAdmin = !!me?.memberships.some((m) => m.role === 'ADMIN');
  if (!isAdmin) return <><TopBar title="ساختمان جدید" back="/console" /><main className="screen"><Empty text="ساختن ساختمان برای ادمین ارسی است." /></main></>;

  const slugOk = /^[a-z0-9-]{3,40}$/.test(slug);
  const opt = (v: string, min: number) => !v.trim() || v.trim().length >= min;
  const valid = name.trim().length >= 2 && slugOk && opt(nameEn, 2) && opt(bankName, 2) && opt(iban, 4);

  const create = async () => {
    setBusy(true); setError(null);
    try {
      const b = await api<{ id: string }>('/buildings', {
        json: { sector, slug, name: name.trim(), ...(nameEn.trim() ? { nameEn: nameEn.trim() } : {}), ...(bankName.trim() ? { bankName: bankName.trim() } : {}), ...(iban.trim() ? { ibanMasked: iban.trim() } : {}) },
      });
      await refresh();
      setBuildingId(b.id);
      router.push('/console/units');
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); setBusy(false); }
  };

  return (
    <>
      <TopBar title="ساختمان جدید" back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        <Card className="form">
          <label className="field">کاربری ساختمان<select required value={sector} onChange={e=>setSector(e.target.value)}><option value="">انتخاب کنید</option><option value="RESIDENTIAL">مسکونی</option><option value="BUSINESS">تجاری و اداری</option></select></label>
          {sector&&<p>{sector==='BUSINESS'?'دفترها، فروشگاه‌ها و بهره‌برداران را در مرحلهٔ بعد وارد کنید.':'واحدها، مالکان و مستأجران را در مرحلهٔ بعد وارد کنید.'}</p>}
          <div className="field"><label htmlFor="n">نام ساختمان</label><input id="n" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="مثلاً: برج سرو" /></div>
          <div className="field ltr"><label htmlFor="ne">نام انگلیسی (اختیاری)</label><input id="ne" value={nameEn} onChange={(e) => setNameEn(e.target.value)} maxLength={80} /></div>
          <div className="field ltr">
            <label htmlFor="s">شناسه‌ی نشانی (slug)</label>
            <input id="s" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={40} placeholder="sarv-tower" />
            <span className="hint" style={{ direction: 'rtl', textAlign: 'start' }}>۳ تا ۴۰ حرف کوچک انگلیسی، رقم یا خط تیره؛ یکتا.</span>
          </div>
          <div className="field"><label htmlFor="bk">بانک حساب ساختمان (اختیاری)</label><input id="bk" value={bankName} onChange={(e) => setBankName(e.target.value)} maxLength={80} /></div>
          <div className="field ltr"><label htmlFor="ib">شبای پوشیده برای نمایش به مالکان (اختیاری)</label><input id="ib" value={iban} onChange={(e) => setIban(e.target.value)} maxLength={40} placeholder="IR•• •••• 4417" /></div>
          <button className="btn" type="button" disabled={busy || !valid || !sector} onClick={() => void create()}>{busy ? '…' : 'ساختن ساختمان'}</button>
          <span className="lbl">شما ادمین این ساختمان می‌شوید. بعد واحدها را اضافه کنید و مدیر و حسابدار را دعوت کنید.</span>
        </Card>
      </main>
    </>
  );
}
