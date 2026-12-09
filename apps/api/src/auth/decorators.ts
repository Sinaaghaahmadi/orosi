import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Role } from '../generated/prisma/enums.js';

export const IS_PUBLIC = 'orosi:public';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'orosi:roles';
/**
 * Require one of the given roles in the building named by the `buildingId` route param
 * (or any building when the route has no such param). ADMIN passes everywhere.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().user;
});

export const CurrentMembership = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().membership;
});

/** Every role the caller holds in the route's building (set by RolesGuard). */
export const CurrentRoles = createParamDecorator((_data: unknown, ctx: ExecutionContext): Role[] => {
  return ctx.switchToHttp().getRequest().roles ?? [];
});
