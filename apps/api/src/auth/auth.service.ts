import { HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { otpCode, sha256 } from '../common/hash.js';
import { normalizePhone } from '../common/phone.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { fixedCodeAllowed } from './demo-code.js';
import { SmsService } from './sms.service.js';

export interface SessionUser {
  id: string;
  phone: string;
  displayName: string | null;
  locale: string;
}

const OTP_TTL_MS = 2 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 3;
const OTP_MIN_INTERVAL_MS = 30 * 1000;
/**
 * Per client address: at most this many code requests in a 15-minute window, across all phones. Generous on
 * purpose: mobile carriers put many subscribers behind one address (CGNAT). Override with OTP_IP_MAX_PER_15MIN.
 */
const OTP_IP_WINDOW_MS = 15 * 60 * 1000;
const otpIpMax = () => Number(process.env.OTP_IP_MAX_PER_15MIN ?? 30);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly sms: SmsService,
  ) {}

  normalizePhone(raw: string): string {
    return normalizePhone(raw);
  }

  /** Accounts exist only through an invite (I-06): an unknown phone cannot request a code. */
  async requestOtp(rawPhone: string, ip?: string): Promise<{ sent: true; retryAfterSeconds: number; ttlSeconds: number; demo: boolean }> {
    const phone = this.normalizePhone(rawPhone);
    // checked before the phone lookup, so the limit also slows down probing which phones are registered
    if (ip) {
      const recent = await this.prisma.otpCode.count({ where: { ip, createdAt: { gt: new Date(Date.now() - OTP_IP_WINDOW_MS) } } });
      if (recent >= otpIpMax()) throw new HttpException('درخواست‌های زیادی از این شبکه رسیده است. چند دقیقه بعد دوباره تلاش کنید', 429);
    }
    const user = await this.prisma.user.findUnique({ where: { phone } });
    const invite = user
      ? null
      : await this.prisma.invite.findFirst({
          where: { phone, usedAt: null, expiresAt: { gt: new Date() } },
        });
    if (!user && !invite) throw new UnauthorizedException('این شماره در ارسی ثبت نشده است');

    const last = await this.prisma.otpCode.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' } });
    if (last && last.expiresAt.getTime() > Date.now() && Date.now() - last.createdAt.getTime() < OTP_MIN_INTERVAL_MS) {
      throw new HttpException('کد قبلی هنوز معتبر است', 429);
    }

    // DEMO_MODE=true lets the fixed OTP_DEV_CODE work in a production build, but only for accounts of sandbox
    // buildings (sample `demo-…` buildings and Example Tower); everyone else gets a random code (see demo-code.ts)
    let fixed = false;
    if (process.env.OTP_DEV_CODE) {
      const slugs = [
        ...(user ? await this.prisma.membership.findMany({ where: { userId: user.id }, select: { building: { select: { slug: true } } } }) : []),
        ...(await this.prisma.invite.findMany({ where: { phone, usedAt: null, expiresAt: { gt: new Date() } }, select: { building: { select: { slug: true } } } })),
      ].map((m) => m.building.slug);
      fixed = fixedCodeAllowed(process.env, slugs);
    }
    let code = fixed ? process.env.OTP_DEV_CODE! : otpCode(6);
    while (!fixed && code === process.env.OTP_DEV_CODE) code = otpCode(6);
    const issued = await this.prisma.otpCode.create({
      data: { phone, codeHash: sha256(`${phone}:${code}`), expiresAt: new Date(Date.now() + OTP_TTL_MS), ip: ip ?? null },
    });
    if (!fixed) {
      try {
        await this.sms.sendOtp(phone, code);
      } catch (error) {
        await this.prisma.otpCode.update({ where: { id: issued.id }, data: { expiresAt: new Date() } });
        throw error;
      }
    }
    return { sent: true, demo: fixed, retryAfterSeconds: OTP_MIN_INTERVAL_MS / 1000, ttlSeconds: OTP_TTL_MS / 1000 };
  }

  async verifyOtp(rawPhone: string, code: string, region?: string): Promise<{ token: string; user: SessionUser }> {
    const phone = this.normalizePhone(rawPhone);
    const ascii = code.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
    const otp = await this.prisma.otpCode.findFirst({
      where: { phone },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.consumedAt || otp.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('کد منقضی شده است. کد تازه بگیرید');
    if (otp.attempts >= OTP_MAX_ATTEMPTS) throw new UnauthorizedException('تعداد تلاش تمام شد. کد تازه بگیرید');

    if (otp.codeHash !== sha256(`${phone}:${ascii}`)) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      const left = OTP_MAX_ATTEMPTS - otp.attempts - 1;
      throw new UnauthorizedException(`کد واردشده با کد ارسالی یکسان نیست. ${left} تلاش دیگر باقی است`);
    }

    const user = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.otpCode.updateMany({
        where: { id: otp.id, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: OTP_MAX_ATTEMPTS } },
        data: { consumedAt: new Date() },
      });
      if (claimed.count !== 1) throw new UnauthorizedException('کد دیگر معتبر نیست');
      let u = await tx.user.findUnique({ where: { phone } });
      if (!u) {
        u = await tx.user.create({ data: { phone } });
      }
      // consume every open invite for this phone into memberships
      const invites = await tx.invite.findMany({ where: { phone, usedAt: null, expiresAt: { gt: new Date() } } });
      if (process.env.OTP_DEV_CODE && ascii === process.env.OTP_DEV_CODE) {
        const buildings = await tx.membership.findMany({ where: { userId: u.id }, select: { buildingId: true } });
        const ids = [...new Set([...buildings, ...invites].map((item) => item.buildingId))];
        const rows = await tx.building.findMany({ where: { id: { in: ids } }, select: { slug: true } });
        if (rows.length !== ids.length || !fixedCodeAllowed(process.env, rows.map((row) => row.slug))) {
          throw new UnauthorizedException('کد تازه بگیرید');
        }
      }
      for (const inv of invites) {
        const has = await tx.membership.findFirst({ where: { userId: u.id, buildingId: inv.buildingId, unitId: inv.unitId ?? null, role: inv.role } });
        if (!has) await tx.membership.create({ data: { userId: u.id, buildingId: inv.buildingId, unitId: inv.unitId, role: inv.role } });
        await tx.invite.update({ where: { id: inv.id }, data: { usedAt: new Date() } });
        // the name the manager knew them by (from a spreadsheet import) until they set their own
        if (!u.displayName && inv.displayName) u = await tx.user.update({ where: { id: u.id }, data: { displayName: inv.displayName } });
      }
      return u;
    });

    const session: SessionUser = { id: user.id, phone: user.phone, displayName: user.displayName, locale: user.locale };
    // every session carries its own id (jti) so signing out can revoke exactly this token
    const token = await this.jwt.signAsync({ sub: user.id, phone: user.phone }, { jwtid: randomUUID() });
    if (process.env.PLATFORM_ANALYTICS === 'true') {
      const cutoff = new Date(Date.now() - 30 * 86400000);
      await this.prisma.$transaction([
        this.prisma.loginPoint.deleteMany({ where: { createdAt: { lt: cutoff } } }),
        this.prisma.loginPoint.create({ data: { userId: user.id, region: region && /^\d{2}$/.test(region) ? region : null } }),
      ]).catch(() => undefined);
    }
    return { token, user: session };
  }

  /**
   * Sign out: the token's id is stored as revoked until the token would have expired, so a copied or stolen token
   * stops working at once (clearing the cookie alone left it valid for the rest of its 30 days).
   */
  async revoke(session: { jti: string; exp: number }, userId: string): Promise<void> {
    const expiresAt = new Date(session.exp * 1000);
    await this.prisma.revokedSession.upsert({ where: { jti: session.jti }, update: {}, create: { jti: session.jti, userId, expiresAt } });
    // housekeeping: a revoked token past its expiry is refused by the signature check anyway
    await this.prisma.revokedSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          include: { building: { select: { id: true, slug: true, name: true } }, unit: { select: { id: true, number: true, floor: true, areaM2: true } } },
        },
      },
    });
    if (!user) throw new UnauthorizedException();
    // presence for the manager's lights: one cheap write an hour at most
    if (!user.lastSeenAt || Date.now() - user.lastSeenAt.getTime() > 3_600_000)
      await this.prisma.user.updateMany({ where: { id: userId, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(Date.now() - 3_600_000) } }] }, data: { lastSeenAt: new Date() } });
    return {
      id: user.id,
      phone: user.phone,
      displayName: user.displayName,
      locale: user.locale,
      memberships: user.memberships.map((m) => ({
        id: m.id,
        role: m.role,
        building: m.building,
        unit: m.unit ? { ...m.unit, areaM2: m.unit.areaM2.toString() } : null,
      })),
    };
  }
}
