'use client';
import Link from 'next/link';
import {FontSize} from '@/components/ProfileTools';
import { TopBar } from '@/components/Shell';
import { Theme } from '@/components/Theme';
import { useSession } from '@/lib/session';
import { ROLE_FA, faDigits } from '@/lib/format';

export default function Profile(){
  const {me,buildingId,setBuildingId,unit,chooseUnit,roles,signOut,crewOnly,atDesk,isStaff}=useSession();
  if(!me)return <main className="screen">در حال دریافت حساب…</main>;
  const buildings=Array.from(new Map(me.memberships.map(m=>[m.building.id,m.building])).values());
  const units=Array.from(new Map(me.memberships.filter(m=>m.building.id===buildingId&&m.unit).map(m=>[m.unit!.id,m.unit!])).values());
  const home=crewOnly?(atDesk?'/lobby':'/console/requests'):isStaff&&!unit?'/console':'/home';
  return <>
    <TopBar title="پروفایل من" sub={me.displayName??undefined} back={home}/>
    <main className="screen">
      <section className="card">
        <h2 className="cardh">{me.displayName||'حساب من'}</h2>
        <div className="metric">شمارهٔ همراه<bdi dir="ltr">{faDigits(me.phone)}</bdi></div>
        <div className="metric">نقش‌های ساختمان<b>{roles.map(r=>ROLE_FA[r]).join('، ')}</b></div>
        <Link href="/changes" className="btn sec">تغییر نام، شماره یا سمت</Link>
      </section>
      <FontSize/>
      <Link href="/notifications" className="btn sec">تنظیم اعلان‌ها</Link>
      <section className="card">
        <label className="field">ساختمان فعال
          <select value={buildingId??''} onChange={e=>setBuildingId(e.target.value)} disabled={buildings.length<2}>
            {buildings.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        {units.length>0&&<label className="field">واحد فعال در خانه
          <select value={unit?.id??''} onChange={e=>chooseUnit(e.target.value)} disabled={units.length<2}>
            {units.map(u=><option key={u.id} value={u.id}>{faDigits(u.number)}</option>)}
          </select>
        </label>}
        <Link className="btn" href={home}>ورود به پنل</Link>
      </section>
      <section className="card">
        <div className="metric">نمایش برنامه<Theme /></div>
        {unit&&<Link className="metric" href="/identity">ثبت مشخصات حقیقی یا حقوقی واحد ‹</Link>}
        <Link className="metric" href="/support">ارسال و پیگیری تیکت ‹</Link>
        <Link className="metric" href="/inbox">اعلان‌ها و تنظیمات ‹</Link>
        <Link className="metric" href="/help">راهنما ‹</Link>
      </section>
      <button className="btn sec" onClick={()=>void signOut()}>خروج از حساب</button>
    </main>
  </>;
}
