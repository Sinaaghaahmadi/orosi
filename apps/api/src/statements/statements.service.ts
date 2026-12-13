import { Injectable, NotFoundException } from '@nestjs/common';
import { periodLabel } from '../common/jalali.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sweepOverdue } from './statement-status.js';

@Injectable()
export class StatementsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Statements of the units the caller is a member of (owner/tenant/proxy), newest first. Only published periods. */
  async mine(userId: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId, unitId: { not: null } }, select: { unitId: true } });
    const unitIds = ms.map((m) => m.unitId!).filter(Boolean);
    await sweepOverdue(this.prisma, { unitIds });
    const rows = await this.prisma.statement.findMany({
      where: { unitId: { in: unitIds }, period: { publishedAt: { not: null } } },
      orderBy: [{ issuedAt: 'desc' }],
      include: { period: true, unit: { select: { id: true, number: true } }, building: { select: { id: true, name: true, ibanMasked: true, bankName: true } } },
    });
    return rows.map((s) => this.view(s));
  }

  async get(userId: string, id: string) {
    await sweepOverdue(this.prisma, { statementId: id });
    const s = await this.prisma.statement.findUnique({ where: { id }, include: { period: { include: { closedBy: { select: { displayName: true } } } }, unit: { select: { id: true, number: true } }, building: { select: { id: true, name: true, ibanMasked: true, bankName: true } } } });
    if (!s) throw new NotFoundException('صورت‌حساب پیدا نشد');
    const allowed = await this.prisma.membership.findFirst({ where: { userId, buildingId: s.buildingId, OR: [{ unitId: s.unitId }, { role: { in: ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'] } }] } });
    if (!allowed) throw new NotFoundException('صورت‌حساب پیدا نشد');
    return this.view(s);
  }

  /** Public verification (PB-01): validity, building, period, hash and close date. No amounts, no names. */
  async verify(id: string) {
    const s = await this.prisma.statement.findUnique({ where: { id }, include: { period: true, building: { select: { name: true } } } });
    if (!s) return { valid: false as const };
    return { valid: true as const, building: s.building.name, period: periodLabel(s.period.year, s.period.month), closedAt: s.period.closedAt, hash: s.hash, periodHash: s.period.hash };
  }

  private view(s: { id: string; amountRial: { toString(): string }; dueDate: Date; status: string; lines: unknown; hash: string; issuedAt: Date; period: { id: string; year: number; month: number; closedAt: Date | null; publishedAt: Date | null; closedBy?: { displayName: string | null } | null }; unit: { id: string; number: string }; building: { id: string; name: string; ibanMasked: string | null; bankName: string | null } }) {
    return {
      id: s.id,
      amountRial: s.amountRial.toString(),
      dueDate: s.dueDate,
      status: s.status,
      lines: s.lines,
      hash: s.hash,
      issuedAt: s.issuedAt,
      period: { id: s.period.id, year: s.period.year, month: s.period.month, label: periodLabel(s.period.year, s.period.month), labelEn: periodLabel(s.period.year, s.period.month, 'en'), closedAt: s.period.closedAt, publishedAt: s.period.publishedAt, closedBy: s.period.closedBy?.displayName ?? null },
      unit: s.unit,
      building: s.building,
    };
  }
}
