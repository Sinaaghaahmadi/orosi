'use client';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

/**
 * Consultation request. Prototype: validates and shows the confirmation; POST to /api/leads is the next step.
 */
export function TalkForm() {
  const t = useTranslations('tk');
  const [done, setDone] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    for (const id of ['bname', 'units', 'phone', 'role']) {
      const f = form.elements.namedItem(id) as HTMLInputElement;
      const ok = f.type === 'checkbox' ? f.checked : f.value.trim().length > 0;
      if (!ok) { setInvalid(id); f.focus(); return; }
    }
    setInvalid(null);
    setDone(true);
  };

  return (
    <form className="form r" id="talkForm" noValidate onSubmit={onSubmit}>
      <div className="field"><label htmlFor="bname">{t('fName')} <span>{t('req')}</span></label><input id="bname" name="bname" type="text" autoComplete="organization" required aria-invalid={invalid === 'bname'} style={invalid === 'bname' ? { borderColor: 'var(--crit)' } : undefined} /></div>
      <div className="grid2">
        <div className="field"><label htmlFor="units">{t('fUnits')} <span>{t('req')}</span></label><input id="units" name="units" type="text" inputMode="numeric" required aria-invalid={invalid === 'units'} style={invalid === 'units' ? { borderColor: 'var(--crit)' } : undefined} /></div>
        <div className="field"><label htmlFor="area">{t('fArea')}</label><input id="area" name="area" type="text" /></div>
      </div>
      <div className="field phone"><label htmlFor="phone">{t('fPhone')} <span>{t('req')}</span></label><input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+98 912 345 6789" required aria-invalid={invalid === 'phone'} style={invalid === 'phone' ? { borderColor: 'var(--crit)' } : undefined} /><span className="hint">{t('hint')}</span></div>
      <label className="chk"><input id="role" name="role" type="checkbox" required /><span>{t('role')}</span></label>
      {!done ? <button className="btn" type="submit" id="submitBtn">{t('send')}</button> : <div className="done-msg" id="doneMsg" role="status"><b>{t('doneH')}</b><p>{t('done')}</p></div>}
    </form>
  );
}
