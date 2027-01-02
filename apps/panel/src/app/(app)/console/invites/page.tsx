'use client';
import { useLoad } from '@/components/ServiceHub';
import { Retry } from '@/components/Retry';
import { useState } from 'react';
import { TopBar } from '@/components/Shell';
import { StaffGate } from '@/components/StaffGate';
import { Card, ErrorNote } from '@/components/ui';
import { api, ApiError, type Role, type UnitRow } from '@/lib/api';
import { faDigits, jalaliDate, ROLE_FA } from '@/lib/format';
import { asciiDigits } from '@/lib/input';
import { useSession } from '@/lib/session';

// Mirrors the API's invite policy: staff roles are granted only by an admin.
const INVITABLE: Partial<Record<Role, Role[]>> = {
  ADMIN: ['OWNER', 'TENANT', 'PROXY', 'STAFF', 'LOBBY', 'TECHNICIAN', 'MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'],
  MANAGER: ['OWNER', 'TENANT', 'PROXY', 'STAFF', 'LOBBY', 'TECHNICIAN'],
};
const UNIT_ROLES: Role[] = ['OWNER', 'TENANT', 'PROXY'];

/** MP-06 Invite a person by phone. They sign in with that phone and receive the role (and unit) at first sign-in. */
export default function InvitesPage() {
  return <StaffGate roles={['MANAGER']} title="دعوت افراد"><Invite /></StaffGate>;
}

function Invite() {
  const { buildingId, roles } = useSession();
  const allowed = [...new Set(roles.flatMap((r) => INVITABLE[r] ?? []))];
  const { data: units, error: unitError, refresh } = useLoad<UnitRow[]>(buildingId ? `/buildings/${buildingId}/units` : '');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('OWNER');
  const [unitId, setUnitId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ phone: string; role: Role; unit: string | null; expiresAt: string } | null>(null);


  const needsUnit = UNIT_ROLES.includes(role);
  const digits = asciiDigits(phone);
  const phoneOk = /^(\+98|0098|0)?9\d{9}$/.test(digits);
  const valid = phoneOk && (!needsUnit || !!unitId);

  const send = async () => {
    if (!buildingId) return;
    setBusy(true); setError(null); setDone(null);
    try {
      const r = await api<{ id: string; code: string; expiresAt: string }>(`/buildings/${buildingId}/invites`, { json: { phone: digits, role, ...(needsUnit || unitId ? { unitId } : {}) } });
      setDone({ phone: digits, role, unit: units?.find((u) => u.id === unitId)?.number ?? null, expiresAt: r.expiresAt });
      setPhone(''); setUnitId('');
    } catch (e) { setError(e instanceof ApiError ? e.message : 'خطا'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <TopBar title="دعوت افراد" back="/console" />
      <main className="screen">
        {error ? <ErrorNote message={error} /> : null}
        {done ? (
          <div className="banner ok" role="status">
            دعوت ثبت شد: <bdi dir="ltr">{faDigits(done.phone)}</bdi> به‌عنوان {ROLE_FA[done.role]}{done.unit ? ` واحد ${faDigits(done.unit)}` : ''}. این شماره تا {jalaliDate(done.expiresAt)} می‌تواند با کد پیامکی وارد اُرُسی شود و نقشش را بگیرد.
          </div>
        ) : null}
        <Card className="form">
          <div className="field ltr"><label htmlFor="ph">شماره‌ی موبایل</label><input id="ph" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0912 345 6789" /></div>
          {phone && !phoneOk ? <div className="banner crit">شماره‌ی موبایل ایران را کامل وارد کنید (مثلاً ۰۹۱۲۳۴۵۶۷۸۹).</div> : null}
          <div className="field"><label htmlFor="role">نقش</label><select id="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{allowed.map((r) => <option key={r} value={r}>{ROLE_FA[r]}</option>)}</select></div>
          {needsUnit ? (
            <div className="field">
              <label htmlFor="u">واحد</label>
              <select id="u" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                <option value="">انتخاب واحد…</option>
                {units?.map((u) => <option key={u.id} value={u.id}>واحد {faDigits(u.number)}</option>)}
              </select>
              {unitError ? <Retry message={unitError} retry={refresh} /> : !units ? <span role="status">در حال دریافت واحدها…</span> : null}
              {units && units.length === 0 ? <span className="hint">ساختمان هنوز واحدی ندارد. ابتدا از «واحدها و افراد» واحد اضافه کنید.</span> : null}
            </div>
          ) : null}
          <button className="btn" type="button" disabled={busy || !valid} onClick={() => void send()}>{busy ? '…' : 'ثبت دعوت'}</button>
          <span className="lbl">{roles.includes('ADMIN') ? 'نقش‌های مدیریتی (مدیر، حسابدار، هیئت‌مدیره، ادمین) فقط با دعوت ادمین داده می‌شوند.' : 'مدیر ساختمان مالک، مستأجر، نماینده و کارکنان را دعوت می‌کند. نقش‌های مدیریتی را ادمین می‌دهد.'} دعوت ۱۴ روز اعتبار دارد.</span>
        </Card>
      </main>
    </>
  );
}
