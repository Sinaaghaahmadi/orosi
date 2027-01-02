import { Injectable, NotFoundException } from '@nestjs/common';
import { periodLabel } from '../common/jalali.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { statementAllocation, sweepOverdue } from './statement-status.js';

interface StatementLine { label: string; basis?: string; amountRial: string; evidenceCount?: number; fund?: string; category?: string }
interface PeriodExpense { id: string; title: string; fund: string; category: string; evidence: { id: string; kind: string; mime: string | null }[] }

/** Lines written before they carried their fund. */
const LABEL_FUND: Record<string, string> = { 'سهم هزینه‌های جاری': 'OPERATING', 'سهم صندوق ذخیره': 'RESERVE', 'شارژ ویژه': 'SPECIAL' };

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
    const docs = await this.periodDocs([...new Set(rows.map((r) => r.period.id))]);
    return rows.map((s) => this.view(s, docs));
  }

  async get(userId: string, id: string) {
    await sweepOverdue(this.prisma, { statementId: id });
    const s = await this.prisma.statement.findUnique({ where: { id }, include: { period: { include: { closedBy: { select: { displayName: true } } } }, unit: { select: { id: true, number: true } }, building: { select: { id: true, name: true, ibanMasked: true, bankName: true } } } });
    if (!s) throw new NotFoundException('صورت‌حساب پیدا نشد');
    const allowed = await this.prisma.membership.findFirst({ where: { userId, buildingId: s.buildingId, OR: [{ unitId: s.unitId }, { role: { in: ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'] } }] } });
    if (!allowed) throw new NotFoundException('صورت‌حساب پیدا نشد');
    const allocation = await this.prisma.$transaction(
      (tx) => statementAllocation(tx, s.unitId, id),
      { isolationLevel: 'RepeatableRead' },
    );
    if (!allocation) throw new NotFoundException('صورت‌حساب پیدا نشد');
    return {
      ...this.view(s, await this.periodDocs([s.period.id])),
      status: allocation.status,
      outstandingRial: allocation.outstandingRial.toString(),
    };
  }

  /** Public verification (PB-01): validity, building, period, hash and close date. No amounts, no names. */
  async verify(id: string) {
    const s = await this.prisma.statement.findUnique({ where: { id }, include: { period: true, building: { select: { name: true } } } });
    if (!s) return { valid: false as const };
    return { valid: true as const, building: s.building.name, period: periodLabel(s.period.year, s.period.month), closedAt: s.period.closedAt, hash: s.hash, periodHash: s.period.hash };
  }

  /** The papers behind each period's spending: every posted expense of the period, with its evidence. */
  private async periodDocs(periodIds: string[]): Promise<Map<string, PeriodExpense[]>> {
    const out = new Map<string, PeriodExpense[]>();
    if (!periodIds.length) return out;
    const rows = await this.prisma.expense.findMany({
      where: { entry: { periodId: { in: periodIds } } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, title: true, fund: true, category: true, entry: { select: { periodId: true } }, evidence: { orderBy: { createdAt: 'asc' }, select: { id: true, kind: true, file: { select: { mime: true } } } } },
    });
    for (const e of rows) {
      const list = out.get(e.entry!.periodId) ?? [];
      list.push({ id: e.id, title: e.title, fund: e.fund, category: e.category, evidence: e.evidence.map((v) => ({ id: v.id, kind: v.kind, mime: v.file?.mime ?? null })) });
      out.set(e.entry!.periodId, list);
    }
    return out;
  }

  private view(s: { id: string; amountRial: { toString(): string }; dueDate: Date; status: string; lines: unknown; hash: string; issuedAt: Date; period: { id: string; year: number; month: number; closedAt: Date | null; publishedAt: Date | null; closedBy?: { displayName: string | null } | null }; unit: { id: string; number: string }; building: { id: string; name: string; ibanMasked: string | null; bankName: string | null } }, docs: Map<string, PeriodExpense[]>) {
    const spent = docs.get(s.period.id) ?? [];
    return {
      id: s.id,
      amountRial: s.amountRial.toString(),
      dueDate: s.dueDate,
      status: s.status,
      // each line with the documents behind it: the period's expenses from the same fund (and category, when the line names one)
      lines: (Array.isArray(s.lines) ? (s.lines as StatementLine[]) : []).map((l) => {
        const fund = l.fund ?? LABEL_FUND[l.label];
        const docs = fund ? spent.filter((e) => e.fund === fund && (!l.category || e.category === l.category)) : [];
        return { ...l, docs: docs.flatMap((e) => e.evidence.map((v) => ({ expenseId: e.id, expenseTitle: e.title, evidenceId: v.id, kind: v.kind, mime: v.mime }))) };
      }),
      hash: s.hash,
      issuedAt: s.issuedAt,
      period: { id: s.period.id, year: s.period.year, month: s.period.month, label: periodLabel(s.period.year, s.period.month), labelEn: periodLabel(s.period.year, s.period.month, 'en'), closedAt: s.period.closedAt, publishedAt: s.period.publishedAt, closedBy: s.period.closedBy?.displayName ?? null },
      unit: s.unit,
      building: s.building,
    };
  }
}
