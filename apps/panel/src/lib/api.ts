/** Thin API client. Money arrives as decimal strings of rials and is never turned into a JS number. */

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? '/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    method: rest.method ?? (json ? 'POST' : 'GET'),
    credentials: 'include',
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
    body: json ? JSON.stringify(json) : rest.body,
    cache: 'no-store',
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join('، ') : data?.message ?? 'خطای ناشناخته';
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export type Role = 'OWNER' | 'TENANT' | 'PROXY' | 'BOARD' | 'MANAGER' | 'ACCOUNTANT' | 'STAFF' | 'LOBBY' | 'TECHNICIAN' | 'ADMIN';
export type Fund = 'OPERATING' | 'RESERVE' | 'SPECIAL';

export interface Me {
  id: string; phone: string; displayName: string | null; locale: string;
  memberships: { id: string; role: Role; building: { id: string; slug: string; name: string }; unit: { id: string; number: string; floor: number; areaM2: string } | null }[];
}
export interface BuildingSummary {
  id: string; slug: string; name: string; nameEn: string | null; bankName: string | null; ibanMasked: string | null; orosiHourDay: number; unitCount: number;
  funds: Record<Fund, string>;
  latestClosed: { id: string; year: number; month: number; closedAt: string | null; hash: string | null; publishedAt: string | null } | null;
  openPeriod: { id: string; year: number; month: number } | null;
  collectionPct: number | null;
  /** the month the collection rate is measured on (the latest closed month that has fallen due) */
  collectionPeriod: { year: number; month: number } | null;
}
export interface Statement {
  outstandingRial?: string; // Detail only. List entries carry the original face value.
  id: string; amountRial: string; dueDate: string; status: 'DUE' | 'PARTIAL' | 'PAID' | 'OVERDUE'; hash: string; issuedAt: string;
  lines: { label: string; split?:{owner:string;tenant:string;percent:number}|null; basis: string; amountRial: string; docs?: StatementDoc[] }[];
  period: { id: string; year: number; month: number; label: string; labelEn: string; closedAt: string | null; publishedAt: string | null; closedBy: string | null };
  unit: { id: string; number: string };
  building: { id: string; name: string; ibanMasked: string | null; bankName: string | null };
}
export interface LatticeMonth { year: number; month: number; label: string; labelEn: string; state: 'none' | 'future' | 'open' | 'closing' | 'closed' | 'latest'; periodId: string | null; closedAt: string | null; hash: string | null }
/** A paper behind a statement line: one piece of evidence of an expense posted that month. */
export interface StatementDoc { expenseId: string; expenseTitle: string; evidenceId: string; kind: string; mime: string | null }

export interface Expense {
  id: string; title: string; vendor: string | null; category: string; fund: Fund; amountRial: string; band: 'A' | 'B' | 'C'; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'POSTED'; createdAt: string;
  maker: { id: string; displayName: string | null };
  evidence: { id: string; kind: string; sha256: string; name: string; mime: string | null; size: number | null }[];
  approvals: { id: string; decision: 'APPROVED' | 'REJECTED'; reason: string | null; createdAt: string; approver: { id: string; displayName: string | null } | null }[];
  policy: { required: number; received: number; quotesRequired: number; approverRoles: readonly string[] };
  entry: { id: string; seq: number; hash: string } | null;
}
export interface LedgerEntry { id: string; seq: number; kind: string; memo: string; createdAt: string; hash: string; lines: { fund: Fund; account: string; unitId: string | null; debitRial: string; creditRial: string }[] }
export interface UnitRow { id: string; number: string; floor: number; areaM2: string; occupancy: 'owner' | 'tenant' | 'proxy'; latestStatement: { id: string; status: Statement['status']; amountRial: string; dueDate: string } | null; overdueCount: number; oldestOverdue: { amountRial: string; dueDate: string } | null; standing: Statement['status'] | null }
export interface Report { period: { id: string; year: number; month: number; label: string; status: string; closedAt: string | null; publishedAt: string | null; hash: string | null }; funds: { fund: Fund; openingRial: string; inRial: string; outRial: string; closingRial: string }[] }
export interface Payment {
  id: string; status: 'PENDING' | 'POSTED' | 'REJECTED'; amountRial: string; bankReference: string; memo: string | null; reason: string | null; createdAt: string; decidedAt: string | null;
  unit: { id: string; number: string }; maker: { id: string; displayName: string | null }; checker: { id: string; displayName: string | null } | null; entry: { id: string; seq: number; hash: string } | null;
  source?: 'STAFF' | 'RESIDENT'; paidOn?: string | null; hasReceipt?: boolean;
}
export interface StaffLedgerEntry extends LedgerEntry { reversesId: string | null; reversedById: string | null; expense: { id: string; title: string; status: string } | null }

export type RequestKind = 'REPAIR' | 'CLEANING' | 'OTHER';
export type RequestStatus = 'RECEIVED' | 'REVIEWING' | 'ASSIGNED' | 'DONE' | 'CLOSED' | 'CANCELED';
export type RequestPriority = 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW';
export interface ServiceRequest {
  id: string; number: number; kind: RequestKind; category: string; scope: 'UNIT' | 'COMMON';
  unit: { id: string; number: string } | null; location: string | null; title: string; body: string | null;
  priority: RequestPriority; status: RequestStatus; dueAt: string; overdue: boolean; createdAt: string; doneAt: string | null; closedAt: string | null;
  requester: { id: string; displayName: string | null } | null; mine: boolean;
  assignee: { id: string; displayName: string | null } | null; contractor: string | null; contractorPhone: string | null;
  entryAllowed: boolean; visitWindow: string | null; costRial: string | null; expenseId: string | null; plan: { id: string; title: string } | null;
  rating: number | null; feedback: string | null; reopenCount: number; followers: number; photoCount: number; followed: boolean;
}
export interface RequestDetail extends ServiceRequest {
  events: { id: string; kind: string; status: RequestStatus | null; note: string | null; internal: boolean; createdAt: string; actor: { id: string; displayName: string | null } | null; byStaff: boolean }[];
  photos: { id: string; mime: string; createdAt: string }[];
  can: { manage: boolean; markDone: boolean; withdraw: boolean; confirm: boolean; reopen: boolean; follow: boolean; cost: boolean };
}
export interface RequestStats { open: number; overdue: number; urgent: number; done90: number; onTimePct: number | null; medianHours: number | null; rating: number | null; ratingCount: number; byCategory: Record<string, number> }
export interface MaintenancePlan { id: string; title: string; kind: RequestKind; category: string; location: string | null; everyDays: number; nextDueAt: string; priority: RequestPriority; contractor: string | null; assigneeId: string | null; active: boolean; last: { id: string; number: number; status: RequestStatus; createdAt: string } | null }
export interface Assignee { id: string; displayName: string | null; phone: string; role: string }

/** Where the API is, for things the browser loads by itself (request photos). */
export const apiUrl = (path: string) => `${BASE}${path}`;

export type FacilityKind = 'POOL' | 'HALL' | 'GYM' | 'SAUNA' | 'BBQ' | 'ROOF' | 'GUEST' | 'OTHER';
export type BookingMode = 'SHARED' | 'EXCLUSIVE';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'WAITLIST' | 'CANCELED' | 'REJECTED' | 'ATTENDED' | 'NO_SHOW';
export type Audience = 'ALL' | 'WOMEN' | 'MEN' | 'FAMILY';
export interface HoursWindow { day: number; from: string; to: string; audience: Audience }
export interface Facility {
  id: string; name: string; kind: FacilityKind; mode: BookingMode; capacity: number; slotMinutes: number; hours: HoursWindow[];
  advanceDays: number; cancelHours: number; weeklyCap: number; maxGuests: number; feeRial: string; depositRial: string;
  needsApproval: boolean; debtGate: boolean; checkIn: boolean; strikeLimit: number; rules: string | null; rulesVersion: number; active: boolean;
  closures?: { id: string; startAt: string; endAt: string; reason: string }[];
}
export interface DaySlot {
  startAt: string; endAt: string; audience: Audience; people: number; bookings: number; waitlist: number; left: number; full: boolean; past: boolean;
  closed: string | null; mine: { id: string; status: BookingStatus } | null; units?: { id: string; unit: string; people: number; status: BookingStatus }[];
}
export interface Booking {
  id: string; facility: { id: string; name: string; kind: FacilityKind; mode: BookingMode; cancelHours: number; checkIn: boolean };
  unit: { id: string; number: string }; user: { id: string; displayName: string | null };
  startAt: string; endAt: string; people: number; audience: Audience; audienceFa: string; status: BookingStatus; feeRial: string; depositRial: string;
  note: string | null; reason: string | null; lateCancel: boolean; checkedInAt: string | null; inspection: 'OK' | 'DAMAGE' | null; inspectionNote: string | null; createdAt: string;
}
export interface BookingDetail extends Booking {
  waitPos: number | null;
  events: { kind: string; status: BookingStatus | null; note: string | null; at: string; actor: { id: string; displayName: string | null } | null }[];
  can: { cancel: boolean; lateCancel: boolean; decide: boolean; checkIn: boolean; noShow: boolean; inspect: boolean; self: boolean };
}
export interface BookingDesk { date: string; today: Booking[]; pending: Booking[]; deposits: Booking[]; usage: { facilityId: string; name: string; bookings: number; usePct: number; noShowPct: number }[] }

// ---------- inbox and «لابی‌من» ----------
export type InboxSection = 'money' | 'service' | 'lobby' | 'building';
export interface Notification { id: string; kind: string; title: string; body: string | null; link: string | null; urgent: boolean; refType: string | null; refId: string | null; readAt: string | null; createdAt: string; section?: InboxSection }
export interface Inbox { unread: number; items: Notification[]; sections?: Record<InboxSection, { total: number; unread: number }>; next?: string | null }
export interface UnitRef { id: string; number: string; block: string | null }
export interface DeskNoteView { text: string | null; quietFrom: string | null; quietTo: string | null; quietNow: boolean; holdPackages: boolean }
export type PackageStatus = 'WAITING' | 'PICKED_UP' | 'RETURNED';
export interface Parcel { id: string; number: number; carrier: string | null; description: string | null; shelf: string | null; perishable: boolean; status: PackageStatus; createdAt: string; pickedUpAt: string | null; pickedUpBy: string | null; override: string | null; remindedAt: string | null; unit: UnitRef; code?: string; deskNote?: DeskNoteView | null }
export type VisitStatus = 'EXPECTED' | 'ASKING' | 'ADMITTED' | 'TURNED_AWAY' | 'LEFT' | 'CANCELED';
export interface Visit { id: string; name: string; plate: string | null; kind: string; kindFa: string; status: VisitStatus; expectedOn: string | null; note: string | null; pass: boolean; askedAt: string | null; answer: 'ADMIT' | 'WAIT' | 'DECLINE' | null; answerNote: string | null; answeredBy: string | null; arrivedAt: string | null; leftAt: string | null; createdAt: string; unit: UnitRef; deskNote?: DeskNoteView | null }
export interface VisitorPass { id: string; unitId: string; name: string; phone: string | null; days: number[]; from: string | null; to: string | null; until: string | null; note: string | null; active: boolean }
export interface ShiftLine { id: string; kind: 'note' | 'handover' | 'incident'; text: string; at: string; by: string | null }
export type NoticeAudience = { all: true } | { blocks: string[] } | { units: string[] };
export interface NoticeView { id: string; title: string; body: string | null; audience: NoticeAudience; urgent: boolean; at: string; by: string | null; recipients: number; read: number }
export interface LobbyDesk {
  date: string;
  stats: { packages: number; perishable: number; stale: number; asking: number; expected: number; inside: number };
  packages: Parcel[];
  visits: Visit[];
  passes: { id: string; name: string; note: string | null; from: string | null; to: string | null; unit: UnitRef }[];
  log: ShiftLine[];
  units: (UnitRef & { deskNote: DeskNoteView | null })[];
  blocks: string[];
  notices: NoticeView[];
}
export interface LobbyMine { units: UnitRef[]; packages: Parcel[]; visits: Visit[]; passes: VisitorPass[]; notes: { unitId: string; text: string | null; quietFrom: string | null; quietTo: string | null; holdPackages: boolean }[] }

// ---------- «رأی‌گیری» ----------
export interface PollTally { options: { votes: number; weight: number; pct: number }[]; voted: number; eligible: number; votedWeight: number; eligibleWeight: number; turnoutPct: number; quorumMet: boolean; leader: number | null }
export interface Poll {
  id: string; number: number; title: string; body: string | null; options: string[]; voters: 'OWNERS' | 'RESIDENTS'; weight: 'UNIT' | 'AREA'; audience: NoticeAudience; quorumPct: number; liveResults: boolean;
  closesAt: string; closedAt: string | null; createdAt: string; by: string | null; open: boolean; eligibleUnits: number; votedUnits: number;
  mine: { unitId: string; number: string; choice: number | null }[]; tally: PollTally | null; can: { vote: boolean; manage: boolean }; waiting?: string[];
}

// ---------- «حساب واحد» ----------
export interface MyPayment { id: string; amountRial: string; bankReference: string; memo: string | null; status: 'PENDING' | 'POSTED' | 'REJECTED'; reason: string | null; source: 'STAFF' | 'RESIDENT'; paidOn: string | null; hasReceipt: boolean; createdAt: string; decidedAt: string | null; unit: string }
export interface ClearanceView { id: string; number: number; code: string; balanceRial: string; purpose: string | null; issuedAt: string; validUntil: string; valid: boolean; ledgerHash: string | null; unit: string }
export interface DuesMine { units: { id: string; number: string; owedRial: string }[]; payments: MyPayment[]; clearances: ClearanceView[] }
export interface Debtor { unitId: string; number: string; owedRial: string; overdue: number; overdueSince: string | null; reachable: boolean; remindedAt: string | null }

export type ContractKind = 'SERVICE' | 'INSURANCE' | 'LICENSE';
export type ContractStatus = 'ACTIVE' | 'ENDING' | 'LAPSED' | 'RENEWED' | 'ENDED';
export interface Contract {
  id: string; number: number; kind: ContractKind; category: string; title: string; vendor: string | null; vendorPhone: string | null;
  startsOn: string | null; endsOn: string; daysLeft: number; status: ContractStatus;
  renews: { id: string; number: number } | null; renewedBy: { id: string; number: number } | null;
  // the office only
  amountRial?: string | null; cycle?: 'MONTH' | 'YEAR' | 'TOTAL' | null; noticeDays?: number; note?: string | null; hasDoc?: boolean; docMime?: string | null;
  endedAt?: string | null; endedReason?: string | null; warnedAt?: string | null; lapsedAt?: string | null; createdAt?: string;
}
export interface ContractSummary { active: number; ending: number; lapsed: number; next: { id: string; title: string; daysLeft: number; status: ContractStatus } | null }

export interface ParkingHold { id: string; startsAt: string; endsAt: string; spot: string; level: string | null; unit?: string; unitId?: string; guestName?: string | null; plate?: string | null }
export interface ParkingMine {
  units: { id: string; number: string; spots: { id: string; code: string; level: string | null }[]; vehicles: { id: string; plate: string; label: string | null }[] }[];
  holds: ParkingHold[]; guestSpots: number;
  alertsOnMe: { id: string; plate: string; note: string | null; answer: string | null; createdAt: string }[];
  sent: { id: string; plate: string; found: boolean; answer: string | null; answeredAt: string | null; createdAt: string }[];
  limits: { holdsPerUnit: number; maxHours: number; aheadDays: number; vehiclesPerUnit: number };
}
export interface GuestSpotDay { id: string; code: string; level: string | null; holds: ParkingHold[] }
export interface SpotRow { id: string; code: string; level: string | null; kind: 'UNIT' | 'GUEST'; active: boolean; note: string | null; unit: { id: string; number: string } | null; now: ParkingHold | null }
export type PlateLookup =
  | { plate: string; kind: 'resident'; unit: string; block: string | null; label: string | null; spots: string[] }
  | { plate: string; kind: 'guest'; unit: string; guestName: string | null; spot: string; startsAt: string; endsAt: string }
  | { plate: string; kind: 'unknown' };

export type PermitPhase = 'REQUESTED' | 'UPCOMING' | 'ACTIVE' | 'OVERDUE' | 'REJECTED' | 'CANCELED' | 'DONE';
export interface Permit {
  id: string; number: number; unit: { id: string; number: string; block: string | null; floor: number };
  scope: string[]; scopeFa: string[]; description: string; contractor: string | null; contractorPhone: string | null; crew: number | null;
  startsOn: string; endsOn: string; days: number; hoursFrom: string; hoursTo: string;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELED' | 'DONE'; phase: PermitPhase; workingNow: boolean;
  conditions: string | null; reason: string | null; requestedBy: string | null; decidedAt: string | null; doneAt: string | null; createdAt: string;
}
export interface PermitsMine { permits: Permit[]; canAsk: { id: string; number: string }[]; limits: { maxDays: number; earliest: string; latest: string } }

export interface KeyItem {
  id: string; number: number; kind: 'HANDOFF' | 'SPARE'; label: string; forName: string | null; forPhone: string | null; validUntil: string | null;
  expired: boolean; locked: boolean; slot: string | null; status: 'EXPECTED' | 'HELD' | 'GIVEN' | 'CANCELED';
  receivedAt: string | null; givenAt: string | null; givenTo: string | null; override: string | null; createdAt: string;
  unit: { id: string; number: string; block: string | null }; by: string | null; code?: string;
}
export interface KeyDesk { keys: KeyItem[]; units: { id: string; number: string; block: string | null }[] }
