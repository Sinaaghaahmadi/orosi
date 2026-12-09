import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IS_PUBLIC, ROLES } from './decorators.js';

/**
 * Building-scoped RBAC.
 * - Any route with a `buildingId` param requires a membership in that building, with or without @Roles.
 * - With @Roles(...), one of the caller's roles in that building must match (ADMIN passes).
 * The guard attaches req.membership (the matching membership) and req.roles (every role the caller
 * holds in that building) for handlers that need to reason about roles.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]);

    const req = ctx.switchToHttp().getRequest<Request & { user: { id: string }; membership?: unknown; roles?: Role[] }>();
    const raw = req.params?.buildingId;
    const buildingId = Array.isArray(raw) ? raw[0] : raw;
    const needsRoles = !!roles && roles.length > 0;
    if (!buildingId && !needsRoles) return true;

    const memberships = await this.prisma.membership.findMany({
      where: { userId: req.user.id, ...(buildingId ? { buildingId } : {}) },
    });
    if (buildingId && memberships.length === 0) throw new ForbiddenException('شما عضو این ساختمان نیستید');

    req.roles = [...new Set(memberships.map((m) => m.role))];
    if (!needsRoles) return true;

    const admin = memberships.find((m) => m.role === 'ADMIN');
    const match = memberships.find((m) => roles.includes(m.role));
    if (!admin && !match) throw new ForbiddenException('این نقش به این عملیات دسترسی ندارد');
    req.membership = match ?? admin;
    return true;
  }
}
