import { Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { SESSION_COOKIE } from './auth.controller.js';
import { IS_PUBLIC } from './decorators.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: unknown; session?: { jti: string; exp: number } }>();
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
    const token = cookies[SESSION_COOKIE] ?? bearer;
    if (!token) throw new UnauthorizedException();

    let payload: { sub: string; phone?:string; jti?: string; exp?: number };
    try {
      payload = await this.jwt.verifyAsync<{ sub: string; phone?:string; jti?: string; exp?: number }>(token);
    } catch {
      throw new UnauthorizedException();
    }
    // sessions are revocable by id; a token without one (issued before revocation existed) cannot be signed out,
    // so it is no longer accepted: its holder signs in again once
    if (!payload.jti || !payload.exp) throw new UnauthorizedException();
    const revoked = await this.prisma.revokedSession.findUnique({ where: { jti: payload.jti }, select: { jti: true } });
    if (revoked) throw new UnauthorizedException();
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, phone: true, displayName: true, locale: true },
    });
    if (!user || (payload.phone && payload.phone!==user.phone)) throw new UnauthorizedException();
    req.user = user;
    req.session = { jti: payload.jti, exp: payload.exp };
    return true;
  }
}
