import type { Role } from '../generated/prisma/enums.js';

/**
 * Who may invite whom (by role) inside one building.
 * Staff roles (board, manager, accountant, admin) are granted only by an ADMIN: otherwise a manager
 * could invite a second phone of their own as BOARD or ADMIN and approve their own expenses.
 */
const INVITABLE_BY: Partial<Record<Role, readonly Role[]>> = {
  ADMIN: ['OWNER', 'TENANT', 'PROXY', 'STAFF', 'LOBBY', 'TECHNICIAN', 'ACCOUNTANT', 'MANAGER', 'BOARD', 'ADMIN'],
  MANAGER: ['OWNER', 'TENANT', 'PROXY', 'STAFF', 'LOBBY', 'TECHNICIAN'],
};

export function canInvite(inviterRoles: readonly Role[], target: Role): boolean {
  return inviterRoles.some((r) => INVITABLE_BY[r]?.includes(target) ?? false);
}

/** Roles that live on a unit: an invite for them must name a unit of the same building. */
export const UNIT_ROLES: readonly Role[] = ['OWNER', 'TENANT', 'PROXY'];
