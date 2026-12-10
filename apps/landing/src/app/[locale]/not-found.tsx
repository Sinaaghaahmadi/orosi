import { getLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const fa = (await getLocale()) === 'fa';
  return (
    <main className="lost">
      <span className="lost-mark" aria-hidden="true">
        ارسی
      </span>
      <h1>{fa ? 'این پنجره به جایی باز نمی‌شود' : 'This window opens onto nothing'}</h1>
      <p>
        {fa
          ? 'صفحه‌ای که دنبالش بودید پیدا نشد.'
          : 'We could not find the page you were looking for.'}
      </p>
      <Link href="/">{fa ? 'بازگشت به خانه' : 'Back to the house'}</Link>
    </main>
  );
}
