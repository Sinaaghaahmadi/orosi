'use client';
export function Theme() {
  return <button type="button" className="theme-switch" aria-label="تغییر حالت روز و شب" onClick={()=>{
    const value=document.body.dataset.theme==='day'?'night':'day';
    document.body.dataset.theme=value;
    try { localStorage.setItem('orosi-theme',value); } catch { /* private browsing */ }
  }}><span>☀ روز</span><span>☾ شب</span></button>;
}
