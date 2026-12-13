/** The manager's lights: shapes from GET /buildings/:id/lights, and their Persian names. */
export type Presence = 'active' | 'joined' | 'invited' | 'none';
export type PayLight = 'paid' | 'pending' | 'due' | 'overdue' | 'none';
export interface LightUnit {
  id: string; number: string; floor: number; block: string | null; areaM2: string;
  occupancy: 'owner' | 'tenant' | 'proxy' | 'empty';
  presence: Presence; pay: PayLight;
  people: { role: 'OWNER' | 'TENANT' | 'PROXY'; name: string | null }[];
  lastSeenAt: string | null; invites: number; pendingReports: number;
  latest: { id: string; status: 'DUE' | 'PARTIAL' | 'PAID' | 'OVERDUE'; amountRial: string; dueDate: string } | null;
  overdue: { amountRial: string; since: string | null } | null;
}
export interface Lights { units: LightUnit[]; presence: Partial<Record<Presence, number>>; pay: Partial<Record<PayLight, number>>; at: string }

export const PRESENCE: Record<Presence, { fa: string; hint: string }> = {
  active: { fa: 'فعال', hint: 'ساکن این هفته اُرُسی را باز کرده' },
  joined: { fa: 'عضو، کم‌پیدا', hint: 'عضو است ولی یک هفته سر نزده' },
  invited: { fa: 'دعوت‌شده', hint: 'دعوت باز است، هنوز وارد نشده' },
  none: { fa: 'بی‌ساکن در اُرُسی', hint: 'کسی برای این واحد ثبت نشده' },
};
export const PAY: Record<PayLight, { fa: string; hint: string }> = {
  paid: { fa: 'پرداخت‌شده', hint: 'شارژ آخرین ماه پرداخت شده' },
  pending: { fa: 'واریز گزارش‌شده', hint: 'ساکن واریز را گزارش کرده؛ منتظر تأیید حسابدار' },
  due: { fa: 'در مهلت', hint: 'صورت‌حساب صادر شده و هنوز مهلت دارد' },
  overdue: { fa: 'سررسید گذشته', hint: 'بدهی از مهلت گذشته' },
  none: { fa: 'بی‌صورت‌حساب', hint: 'هنوز صورت‌حسابی صادر نشده' },
};
export const OCC_FA: Record<LightUnit['occupancy'], string> = { owner: 'مالک‌نشین', tenant: 'مستأجرنشین', proxy: 'با نماینده', empty: 'بی‌ساکن ثبت‌شده' };
