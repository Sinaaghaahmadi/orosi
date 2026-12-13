import type { RequestPriority, RequestStatus, Role } from '../generated/prisma/enums.js';

/** Hours from report to "should be done" for each priority. */
export const SLA_HOURS: Record<RequestPriority, number> = { URGENT: 4, HIGH: 24, NORMAL: 72, LOW: 168 };

/** Days a DONE request waits for the requester before it closes by itself. */
export const AUTO_CLOSE_DAYS = 7;
/** Days after closing in which the requester may still reopen. */
export const REOPEN_DAYS = 7;
/** A common-area report this recent, same category and place, is offered as "the same problem". */
export const DUPLICATE_DAYS = 14;

export const PHOTO_MAX_BYTES = 600 * 1024;
export const PHOTOS_PER_REQUEST = 4;
export const PHOTO_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const CATEGORIES = {
  REPAIR: ['plumbing', 'electrical', 'elevator', 'hvac', 'door', 'facade', 'security', 'pool', 'other'],
  CLEANING: ['common', 'stairs', 'parking', 'pool', 'garbage', 'pest', 'other'],
  OTHER: ['noise', 'parking', 'lost', 'suggestion', 'other'],
} as const;

export const OPEN: readonly RequestStatus[] = ['RECEIVED', 'REVIEWING', 'ASSIGNED'];
export const isOpen = (s: RequestStatus) => OPEN.includes(s);

/** Roles that run the building's care: they see everything and move any request. */
export const MANAGE_ROLES: readonly Role[] = ['MANAGER', 'BOARD', 'ADMIN'];
/** Roles that see every request but only act where the rules below allow. */
export const STAFF_ROLES: readonly Role[] = ['MANAGER', 'BOARD', 'ADMIN', 'STAFF', 'ACCOUNTANT', 'LOBBY', 'TECHNICIAN'];
/** Roles that do the work: they close only what is assigned to them. */
export const WORKER_ROLES: readonly Role[] = ['STAFF', 'TECHNICIAN'];

export const canManage = (roles: readonly Role[]) => roles.some((r) => MANAGE_ROLES.includes(r));
export const isStaff = (roles: readonly Role[]) => roles.some((r) => STAFF_ROLES.includes(r));

export function dueAt(from: Date, priority: RequestPriority): Date {
  return new Date(from.getTime() + SLA_HOURS[priority] * 3600_000);
}

export function isOverdue(r: { status: RequestStatus; dueAt: Date }, now = new Date()): boolean {
  return isOpen(r.status) && r.dueAt.getTime() < now.getTime();
}

/** Moves staff may make. DONE and CLOSED are left by the requester (close, reopen); CANCELED is final. */
const MOVES: Record<RequestStatus, readonly RequestStatus[]> = {
  RECEIVED: ['REVIEWING', 'ASSIGNED', 'DONE', 'CANCELED'],
  REVIEWING: ['ASSIGNED', 'DONE', 'CANCELED'],
  ASSIGNED: ['REVIEWING', 'DONE', 'CANCELED'],
  DONE: [],
  CLOSED: [],
  CANCELED: [],
};

/**
 * Whether `roles` may move a request from `from` to `to`.
 * A manager moves any open request. A STAFF member or TECHNICIAN moves only a request assigned to them, and only to DONE.
 */
export function canMove(from: RequestStatus, to: RequestStatus, roles: readonly Role[], assignedToMe: boolean): boolean {
  if (!MOVES[from].includes(to)) return false;
  if (canManage(roles)) return true;
  return roles.some((r) => WORKER_ROLES.includes(r)) && assignedToMe && to === 'DONE';
}

export const STATUS_FA: Record<RequestStatus, string> = {
  RECEIVED: 'دریافت شد',
  REVIEWING: 'در حال بررسی',
  ASSIGNED: 'ارجاع شد',
  DONE: 'انجام شد',
  CLOSED: 'بسته شد',
  CANCELED: 'لغو شد',
};
