/** The manager's lights: two lamps per unit, one for who is there and one for where the unit stands on dues. */

export type Presence = 'active' | 'joined' | 'invited' | 'none';
export type PayLight = 'paid' | 'pending' | 'due' | 'overdue' | 'none';

export const ACTIVE_DAYS = 7;

/** Who is there: someone used the app in the last week; members who have not; only open invites; nobody. */
export function presenceOf(members: { lastSeenAt: Date | null }[], openInvites: number, now = Date.now()): Presence {
  if (members.some((m) => m.lastSeenAt && now - m.lastSeenAt.getTime() < ACTIVE_DAYS * 86_400_000)) return 'active';
  if (members.length) return 'joined';
  return openInvites > 0 ? 'invited' : 'none';
}

/**
 * Where the unit stands: anything overdue wins; then a resident's transfer report waiting for the accountant;
 * then the latest statement's state. No statement yet: no light.
 */
export function payLightOf(latest: 'DUE' | 'PARTIAL' | 'PAID' | 'OVERDUE' | null, overdueCount: number, pendingReports: number): PayLight {
  if (overdueCount > 0 || latest === 'OVERDUE') return 'overdue';
  if (pendingReports > 0 && latest !== 'PAID') return 'pending';
  if (latest === 'PAID') return 'paid';
  if (latest === 'DUE' || latest === 'PARTIAL') return 'due';
  return 'none';
}
