import type { SiteCopy } from '@/copy';
import { Kicker } from '../Bits';

export function Invite({ c, locale }: { c: SiteCopy['invite']; locale: string }) {
  const english = locale === 'en';
  return (
    <section id="invite" className="band">
      <div className="wrap inviteg">
        <div>
          <Kicker>{c.kicker}</Kicker>
          <h2>{english ? 'Request a setup call' : 'درخواست راه‌اندازی ساختمان'}</h2>
          <p className="lead">
            {english ? 'Verify your phone and keep the tracking ID for follow-up.'
              : 'شماره همراه خود را تأیید کنید و کد پیگیری درخواست را برای هماهنگی راه‌اندازی نگه دارید.'}
          </p>
        </div>
        <div>
          <a className="btn gold" href={english ? '/en#register' : '/#register'}>
            {english ? 'Register your building' : 'ثبت رایگان ساختمان'}
          </a>
        </div>
      </div>
    </section>
  );
}
