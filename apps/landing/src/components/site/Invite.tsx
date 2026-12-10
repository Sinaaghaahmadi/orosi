'use client';
import { useState, type FormEvent } from 'react';
import type { SiteCopy } from '@/copy';
import { Kicker } from '../Bits';

/**
 * Invitation request. There is no endpoint yet: it validates, then says plainly that nothing was sent.
 * POST to /api/leads is the next step.
 */
export function Invite({ c, seal }: { c: SiteCopy['invite']; seal: string }) {
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [done, setDone] = useState(false);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = (id: string) => e.currentTarget.elements.namedItem(id) as HTMLInputElement;
    const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    const b = el('name').value.trim();
    const miss: string[] = [];
    if (!b) miss.push(c.missName);
    if (!(Number(el('units').value) >= 1)) miss.push(c.missUnits);
    if (!/^(\+98|0)?9\d{9}$/.test(latin(el('phone').value).replace(/\s/g, '')))
      miss.push(c.missPhone);
    if (!el('role').checked) miss.push(c.missRole);
    if (miss.length) {
      setErr(c.missing + miss.join(c.sep));
      return;
    }
    setErr('');
    setName(b);
    setDone(true);
  };

  return (
    <section id="invite" className="band">
      <div className="wrap inviteg">
        <div>
          <Kicker>{c.kicker}</Kicker>
          <h2>{c.h}</h2>
          <p className="lead">{c.lead}</p>
          <ol className="steps">
            {c.steps.map(([b, t]) => (
              <li key={b}>
                <span>
                  <b>{b}</b> {t}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="card">
          <div hidden={done}>
            <h3>{c.formH}</h3>
            <form id="f" noValidate onSubmit={onSubmit}>
              <label htmlFor="f-name">
                {c.name} *<input type="text" id="f-name" name="name" autoComplete="off" />
              </label>
              <label htmlFor="f-units">
                {c.units} *
                <input type="number" id="f-units" name="units" inputMode="numeric" min="1" />
              </label>
              <label htmlFor="f-area">
                {c.area}
                <input type="text" id="f-area" name="area" />
              </label>
              <label htmlFor="f-phone">
                {c.phone} *
                <input
                  type="tel"
                  id="f-phone"
                  name="phone"
                  inputMode="tel"
                  dir="ltr"
                  placeholder="09xx xxx xxxx"
                />
              </label>
              <label className="chk" htmlFor="f-role">
                <input type="checkbox" id="f-role" name="role" />
                {c.role}
              </label>
              <p className="err" role="alert">
                {err}
              </p>
              <button className="btn gold" type="submit">
                {c.send}
              </button>
            </form>
          </div>
          <div className={`done${done ? ' on' : ''}`} role="status">
            <div className="wax" dangerouslySetInnerHTML={{ __html: seal }} />
            <b>{c.doneName.replace('{v}', name)}</b>
            <p style={{ marginInline: 'auto', color: 'var(--mute)' }}>{c.done}</p>
            <button className="btn ghost" type="button" onClick={() => setDone(false)}>
              {c.again}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
