/** The four entrances of اُرُسی: one sign-in, a door for each kind of person, each landing where their work is. */
import type { Me, Role } from './api';

export type Door = 'home' | 'office' | 'desk' | 'crew';
export const DOORS: { key: Door; fa: string; who: string; tag: string; hint: string; roles: Role[]; to: string }[] = [
  { key: 'home', fa: 'ساکنان', who: 'مالک، مستأجر یا نماینده', tag: 'صورت‌حساب، مهمان و مرسوله، رزرو و رسیدگی.', hint: 'با شماره‌ای که مدیر ساختمان برای واحد شما ثبت کرده.', roles: ['OWNER', 'TENANT', 'PROXY'], to: '/home' },
  { key: 'office', fa: 'دفتر مدیریت', who: 'مدیر، هیئت‌مدیره یا حسابدار', tag: 'شارژ، تأیید هزینه، بستن ماه و چراغ‌های ساختمان.', hint: 'نقش‌های مدیریتی را فقط ادمین اُرُسی می‌دهد.', roles: ['MANAGER', 'BOARD', 'ACCOUNTANT', 'ADMIN'], to: '/console' },
  { key: 'desk', fa: 'میز لابی', who: 'لابی‌من و نگهبانی', tag: 'مهمان، مرسوله، کلید امانتی و دفتر شیفت.', hint: 'روی تبلت لابی، این در به خاطر سپرده می‌شود.', roles: ['LOBBY', 'STAFF'], to: '/lobby' },
  { key: 'crew', fa: 'اکیپ فنی', who: 'تکنسین و سرویس‌کار', tag: 'کارهای سپرده‌شده به شما، با آدرس و مهلت.', hint: 'مأموریت‌های ارجاع‌شده را در «کارهای من» ببینید.', roles: ['TECHNICIAN', 'STAFF'], to: '/console/requests' },
];
export const doorOf = (k: string | null): Door => (DOORS.some((d) => d.key === k) ? (k as Door) : 'home');

/**
 * Where to land after sign-in: the chosen door when the person holds one of its roles; otherwise the door their
 * roles fit best (a manager who came in by the residents' door still lands at home, where the console is a tab away).
 */
export function landingFor(door: Door, me: Pick<Me, 'memberships'>): { to: string; matched: boolean } {
  const roles = new Set(me.memberships.map((m) => m.role));
  const chosen = DOORS.find((d) => d.key === door)!;
  if (chosen.roles.some((r) => roles.has(r))) return { to: chosen.to, matched: true };
  if (me.memberships.some((m) => m.unit)) return { to: '/home', matched: false };
  const fit = DOORS.find((d) => d.roles.some((r) => roles.has(r)));
  return { to: fit?.to ?? '/home', matched: false };
}
