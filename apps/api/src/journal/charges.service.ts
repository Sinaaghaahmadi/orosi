import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { periodLabel, toGregorian } from '../common/jalali.js';
import { lockBuildingLedger } from '../common/locks.js';
import type { Prisma } from '../generated/prisma/client.js';
import { allocateByWeight, parseRial, rialToString } from '../common/money.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JournalService, type LineInput } from './journal.service.js';

const STAFF_ROLES = ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'] as const;

@Injectable()
export class ChargesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly journal: JournalService,
  ) {}

  async isStaff(userId: string, buildingId: string) {
    const m = await this.prisma.membership.findFirst({ where: { userId, buildingId, role: { in: [...STAFF_ROLES] } } });
    return !!m;
  }

  async ownUnitId(userId: string, buildingId: string) {
    const m = await this.prisma.membership.findFirst({ where: { userId, buildingId, unitId: { not: null } } });
    return m?.unitId ?? null;
  }

  /**
   * The period to charge. Periods only move forward and a building has one open month at a time:
   * a new period may be created only when none is open, and only as the month right after the latest one
   * (or as the very first period). Call under lockBuildingLedger.
   */
  async getOrCreateOpenPeriod(buildingId: string, year: number, month: number, tx: Prisma.TransactionClient = this.prisma) {
    const existing = await tx.fiscalPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year, month } } });
    if (existing) return existing;
    const open = await tx.fiscalPeriod.findFirst({ where: { buildingId, status: { not: 'CLOSED' } }, orderBy: [{ year: 'asc' }, { month: 'asc' }] });
    if (open) throw new ConflictException(`دوره‌ی باز ${periodLabel(open.year, open.month)} است؛ شارژ فقط برای دوره‌ی باز صادر می‌شود`);
    const latest = await tx.fiscalPeriod.findFirst({ where: { buildingId }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
    if (latest) {
      const next = latest.month === 12 ? { y: latest.year + 1, m: 1 } : { y: latest.year, m: latest.month + 1 };
      if (year !== next.y || month !== next.m) throw new ConflictException(`دوره‌ی بعدی ${periodLabel(next.y, next.m)} است`);
    }
    return tx.fiscalPeriod.create({ data: { buildingId, year, month } });
  }

  /**
   * One CHARGE entry per unit: operating share by area (allocated exactly), reserve contribution equal per unit.
   * Dr receivable:unit → Cr charges (OPERATING); Dr receivable:unit → Cr contributions (RESERVE).
   */
  async issueMonthlyCharges(
    buildingId: string,
    dto: { year: number; month: number; operatingTotalRial: string; reservePerUnitRial: string; dueDay: number },
    actorId: string,
  ) {
    const units = await this.prisma.unit.findMany({ where: { buildingId }, orderBy: { number: 'asc' } });
    if (units.length === 0) throw new BadRequestException('ساختمان هنوز واحدی ندارد');
    const weights = units.map((u) => BigInt(Math.round(Number(u.areaM2) * 100)));
    // Charges are issued in whole tomans: allocate the toman total by area, then scale back to rials.
    // The ledger still stores rials; a total that is not a multiple of 10 rials is rejected up front.
    const operatingTotal = parseRial(dto.operatingTotalRial);
    if (operatingTotal % 10n !== 0n) throw new BadRequestException('مبلغ شارژ باید به تومان کامل باشد (مضرب ۱۰ ریال)');
    const operating = allocateByWeight(operatingTotal / 10n, weights).map((t) => t * 10n);
    const reserve = parseRial(dto.reservePerUnitRial);
    if (reserve % 10n !== 0n) throw new BadRequestException('سهم صندوق ذخیره باید به تومان کامل باشد');
    const dueDate = toGregorian(dto.year, dto.month, dto.dueDay);

    const results: { unitId: string; number: string; amountRial: string }[] = [];
    const periodId = await this.prisma.$transaction(async (tx) => {
      // the "already issued?" check and the inserts happen under one building lock: a double click cannot charge twice
      await lockBuildingLedger(tx, buildingId);
      const period = await this.getOrCreateOpenPeriod(buildingId, dto.year, dto.month, tx);
      if (period.status !== 'OPEN') throw new ConflictException('دوره بسته است');
      const already = await tx.journalEntry.count({ where: { periodId: period.id, kind: 'CHARGE' } });
      if (already > 0) throw new ConflictException('شارژ این دوره قبلاً صادر شده است');
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const lines: LineInput[] = [
          { fund: 'OPERATING', account: 'receivable', unitId: u.id, debitRial: operating[i] },
          { fund: 'OPERATING', account: 'charges', creditRial: operating[i] },
        ];
        if (reserve > 0n) {
          lines.push({ fund: 'RESERVE', account: 'receivable', unitId: u.id, debitRial: reserve });
          lines.push({ fund: 'RESERVE', account: 'contributions', creditRial: reserve });
        }
        await this.journal.post(
          { buildingId, periodId: period.id, kind: 'CHARGE', memo: `شارژ واحد ${u.number}`, lines, createdById: actorId },
          tx,
        );
        results.push({ unitId: u.id, number: u.number, amountRial: rialToString(operating[i] + reserve) });
      }
      return period.id;
    });
    return { periodId, dueDate, units: results };
  }

  /**
   * Offline payment: Dr bank → Cr receivable:unit (OPERATING first, then RESERVE, oldest-first per D-60 simplified).
   * A MANAGER-recorded payment is the maker side; posting still happens here (0.3 keeps accountant confirmation as a follow-up).
   */
  async recordPayment(
    buildingId: string,
    dto: { unitId: string; amountRial: string; bankReference: string; memo?: string },
    actorId: string,
    role: string,
  ) {
    const unit = await this.prisma.unit.findFirst({ where: { id: dto.unitId, buildingId } });
    if (!unit) throw new NotFoundException('واحد پیدا نشد');
    const period = await this.prisma.fiscalPeriod.findFirst({ where: { buildingId, status: 'OPEN' }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
    if (!period) throw new ConflictException('دوره‌ی بازی وجود ندارد');
    const amount = parseRial(dto.amountRial);
    if (amount <= 0n) throw new BadRequestException('مبلغ باید بزرگ‌تر از صفر باشد');

    // outstanding per fund for this unit
    const rows = await this.prisma.journalLine.groupBy({
      by: ['fund'],
      where: { unitId: unit.id, account: 'receivable' },
      _sum: { debitRial: true, creditRial: true },
    });
    const outstanding = new Map<'OPERATING' | 'RESERVE' | 'SPECIAL', bigint>();
    for (const r of rows) outstanding.set(r.fund, parseRial(r._sum.debitRial?.toString() ?? '0') - parseRial(r._sum.creditRial?.toString() ?? '0'));

    let left = amount;
    const lines: LineInput[] = [];
    for (const fund of ['OPERATING', 'RESERVE', 'SPECIAL'] as const) {
      const due = outstanding.get(fund) ?? 0n;
      if (due <= 0n || left <= 0n) continue;
      const take = due < left ? due : left;
      lines.push({ fund, account: 'bank', debitRial: take });
      lines.push({ fund, account: 'receivable', unitId: unit.id, creditRial: take });
      left -= take;
    }
    if (left > 0n) {
      // overpayment stays as a credit on the unit's operating receivable
      lines.push({ fund: 'OPERATING', account: 'bank', debitRial: left });
      lines.push({ fund: 'OPERATING', account: 'receivable', unitId: unit.id, creditRial: left });
    }
    const entry = await this.journal.post({
      buildingId,
      periodId: period.id,
      kind: 'PAYMENT',
      memo: `${dto.memo ?? 'پرداخت'} · واحد ${unit.number} · ${dto.bankReference} · ثبت توسط ${role}`,
      lines,
      createdById: actorId,
    });
    await this.refreshStatementStatus(unit.id);
    return entry;
  }

  /**
   * Recompute DUE/PARTIAL/PAID/OVERDUE for the unit's latest statement. Payments are allocated oldest-first (D-60):
   * outstanding(S) = receivable charged in periods ≤ S − every payment ever credited to the unit.
   */
  async refreshStatementStatus(unitId: string) {
    const st = await this.prisma.statement.findFirst({ where: { unitId }, orderBy: { issuedAt: 'desc' }, include: { period: true } });
    if (!st) return;
    const charged = await this.prisma.journalLine.aggregate({
      where: { unitId, account: 'receivable', entry: { period: { OR: [{ year: { lt: st.period.year } }, { year: st.period.year, month: { lte: st.period.month } }] } } },
      _sum: { debitRial: true },
    });
    const credited = await this.prisma.journalLine.aggregate({ where: { unitId, account: 'receivable' }, _sum: { creditRial: true } });
    const bal = parseRial(charged._sum.debitRial?.toString() ?? '0') - parseRial(credited._sum.creditRial?.toString() ?? '0');
    const amount = parseRial(st.amountRial.toString());
    const status = bal <= 0n ? 'PAID' : bal < amount ? 'PARTIAL' : st.dueDate < new Date() ? 'OVERDUE' : 'DUE';
    // status is the one mutable column on a statement (it is derived, not authored)
    await this.prisma.$executeRaw`UPDATE "Statement" SET "status" = ${status}::"StatementStatus" WHERE "id" = ${st.id}`;
  }
}
