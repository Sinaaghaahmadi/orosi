import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import type { Role } from '../generated/prisma/enums.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { IS_PUBLIC, ROLES } from './decorators.js';
import { canInvite } from './invite-policy.js';
import { RolesGuard } from './roles.guard.js';

describe('invite policy', () => {
  it('lets a manager invite residents only', () => {
    for (const r of ['OWNER', 'TENANT', 'PROXY', 'STAFF'] as Role[]) expect(canInvite(['MANAGER'], r)).toBe(true);
    for (const r of ['BOARD', 'ADMIN', 'MANAGER', 'ACCOUNTANT'] as Role[]) expect(canInvite(['MANAGER'], r)).toBe(false);
  });
  it('lets an admin invite any role', () => {
    for (const r of ['OWNER', 'BOARD', 'MANAGER', 'ACCOUNTANT', 'ADMIN'] as Role[]) expect(canInvite(['ADMIN'], r)).toBe(true);
  });
  it('gives residents and board no invite rights', () => {
    expect(canInvite(['OWNER', 'BOARD'], 'OWNER')).toBe(false);
  });
});

type M = { userId: string; buildingId: string; role: Role };

function guardWith(memberships: M[], meta: { roles?: Role[]; isPublic?: boolean }) {
  const reflector = { getAllAndOverride: (key: string) => (key === ROLES ? meta.roles : key === IS_PUBLIC ? meta.isPublic : undefined) } as unknown as Reflector;
  const prisma = {
    membership: {
      findMany: async ({ where }: { where: { userId: string; buildingId?: string } }) =>
        memberships.filter((m) => m.userId === where.userId && (!where.buildingId || m.buildingId === where.buildingId)),
    },
  } as unknown as PrismaService;
  return new RolesGuard(reflector, prisma);
}

function ctx(req: Record<string, unknown>) {
  return { getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const ms: M[] = [
    { userId: 'u1', buildingId: 'A', role: 'OWNER' },
    { userId: 'u2', buildingId: 'A', role: 'MANAGER' },
    { userId: 'u2', buildingId: 'A', role: 'BOARD' },
    { userId: 'u3', buildingId: 'B', role: 'ADMIN' },
  ];

  it('refuses a non-member on a building route without @Roles', async () => {
    const req = { user: { id: 'u1' }, params: { buildingId: 'B' } };
    await expect(guardWith(ms, {}).canActivate(ctx(req))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets a member read their own building and exposes all their roles', async () => {
    const req: Record<string, unknown> = { user: { id: 'u2' }, params: { buildingId: 'A' } };
    await expect(guardWith(ms, {}).canActivate(ctx(req))).resolves.toBe(true);
    expect(req.roles).toEqual(['MANAGER', 'BOARD']);
  });

  it('does not let an admin of another building in', async () => {
    const req = { user: { id: 'u3' }, params: { buildingId: 'A' } };
    await expect(guardWith(ms, { roles: ['MANAGER'] }).canActivate(ctx(req))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('still enforces @Roles inside the building', async () => {
    const req = { user: { id: 'u1' }, params: { buildingId: 'A' } };
    await expect(guardWith(ms, { roles: ['ACCOUNTANT'] }).canActivate(ctx(req))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('skips routes with no building and no @Roles', async () => {
    const req = { user: { id: 'u1' }, params: {} };
    await expect(guardWith(ms, {}).canActivate(ctx(req))).resolves.toBe(true);
  });
});
