import { BadRequestException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { otpCode, sha256 } from '../common/hash.js';
import { PrismaService } from '../prisma/prisma.service.js';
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

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly sms: SmsService,
  ) {}

  normalizePhone(raw: string): string {
    const ascii = raw.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[\s-]/g, '');
    if (/^09\d{9}$/.test(ascii)) return `+98${ascii.slice(1)}`;
    if (/^9\d{9}$/.test(ascii)) return `+98${ascii}`;
    if (/^\+989\d{9}$/.test(ascii)) return ascii;
    if (/^00989\d{9}$/.test(ascii)) return `+${ascii.slice(2)}`;
    throw new BadRequestException('شماره‌ی همراه معتبر نیست');
  }

  /** Accounts exist only through an invite (I-06): an unknown phone cannot request a code. */
  async requestOtp(rawPhone: string): Promise<{ sent: true; ttlSeconds: number }> {
    const phone = this.normalizePhone(rawPhone);
    const user = await this.prisma.user.findUnique({ where: { phone } });
    const invite = user
      ? null
      : await this.prisma.invite.findFirst({
          where: { phone, usedAt: null, expiresAt: { gt: new Date() } },
        });
    if (!user && !invite) throw new UnauthorizedException('این شماره در ارسی ثبت نشده است');

    const last = await this.prisma.otpCode.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' } });
    if (last && Date.now() - last.createdAt.getTime() < OTP_MIN_INTERVAL_MS) {
      throw new HttpException('کد قبلی هنوز معتبر است', 429);
    }

    // DEMO_MODE=true (Vercel demo only) lets the fixed OTP_DEV_CODE work in a production build. Never set it on a real deployment.
    const fixedCodeAllowed = process.env.NODE_ENV !== 'production' || process.env.DEMO_MODE === 'true';
    const code = process.env.OTP_DEV_CODE && fixedCodeAllowed ? process.env.OTP_DEV_CODE : otpCode(6);
    await this.prisma.otpCode.create({
      data: { phone, codeHash: sha256(`${phone}:${code}`), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
    });
    await this.sms.sendOtp(phone, code);
    return { sent: true, ttlSeconds: OTP_TTL_MS / 1000 };
  }

  async verifyOtp(rawPhone: string, code: string): Promise<{ token: string; user: SessionUser }> {
    const phone = this.normalizePhone(rawPhone);
    const ascii = code.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
    const otp = await this.prisma.otpCode.findFirst({
      where: { phone, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp) throw new UnauthorizedException('کد منقضی شده است. کد تازه بگیرید');
    if (otp.attempts >= OTP_MAX_ATTEMPTS) throw new UnauthorizedException('تعداد تلاش تمام شد. کد تازه بگیرید');

    if (otp.codeHash !== sha256(`${phone}:${ascii}`)) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      const left = OTP_MAX_ATTEMPTS - otp.attempts - 1;
      throw new UnauthorizedException(`کد واردشده با کد ارسالی یکسان نیست. ${left} تلاش دیگر باقی است`);
    }

    const user = await this.prisma.$transaction(async (tx) => {
      await tx.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
      let u = await tx.user.findUnique({ where: { phone } });
      if (!u) {
        u = await tx.user.create({ data: { phone } });
      }
      // consume every open invite for this phone into memberships
      const invites = await tx.invite.findMany({ where: { phone, usedAt: null, expiresAt: { gt: new Date() } } });
      for (const inv of invites) {
        const has = await tx.membership.findFirst({ where: { userId: u.id, buildingId: inv.buildingId, unitId: inv.unitId ?? null, role: inv.role } });
        if (!has) await tx.membership.create({ data: { userId: u.id, buildingId: inv.buildingId, unitId: inv.unitId, role: inv.role } });
        await tx.invite.update({ where: { id: inv.id }, data: { usedAt: new Date() } });
      }
      return u;
    });

    const session: SessionUser = { id: user.id, phone: user.phone, displayName: user.displayName, locale: user.locale };
    const token = await this.jwt.signAsync({ sub: user.id, phone: user.phone });
    return { token, user: session };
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
