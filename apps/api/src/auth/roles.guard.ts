import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IS_PUBLIC, ROLES } from './decorators.js';

/**
 * Building-scoped RBAC. A route with @Roles(...) must carry a `buildingId` param; the guard
 * loads the caller's memberships in that building and attaches the matching one as req.membership.
 * Without @Roles, any signed-in user passes (services still filter by membership).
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
    if (!roles || roles.length === 0) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user: { id: string }; membership?: unknown }>();
    const raw = req.params.buildingId;
    const buildingId = Array.isArray(raw) ? raw[0] : raw;
    const memberships = await this.prisma.membership.findMany({
      where: { userId: req.user.id, ...(buildingId ? { buildingId } : {}) },
    });
    const admin = memberships.find((m) => m.role === 'ADMIN');
    const match = memberships.find((m) => roles.includes(m.role));
    if (!admin && !match) throw new ForbiddenException('این نقش به این عملیات دسترسی ندارد');
    req.membership = match ?? admin;
    return true;
  }
}
