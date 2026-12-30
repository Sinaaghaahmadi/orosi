import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { faDigits as faDigitsLocal, jalaliMonthLength, periodLabel, statementDueDate } from '../common/jalali.js';
import { lockBuildingLedger } from '../common/locks.js';
import type { Prisma } from '../generated/prisma/client.js';
import { calculate, type Plan } from './allocation.js';
import { parseRial, rialToString } from '../common/money.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { refreshUnitStatements } from '../statements/statement-status.js';
import { JournalService, type LineInput } from './journal.service.js';

const STAFF_ROLES = ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'] as const;

@Injectable()
export class ChargesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly journal: JournalService,
    @Optional() private readonly inbox?: InboxService,
  ) {}

  async isStaff(userId: string, buildingId: string) {
    const m = await this.prisma.membership.findFirst({ where: { userId, buildingId, role: { in: [...STAFF_ROLES] } } });
    return !!m;
  }

  /** Every unit the caller holds in the building (an owner may hold several). */
  async ownUnitIds(userId: string, buildingId: string): Promise<string[]> {
    const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, unitId: { not: null } }, select: { unitId: true } });
    return [...new Set(ms.map((m) => m.unitId!))];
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
  async checklist(buildingId:string){
    const [payments,expenses,period]=await Promise.all([
      this.prisma.payment.count({where:{buildingId,status:'PENDING'}}),
      this.prisma.expense.count({where:{buildingId,status:{in:['APPROVED','PENDING']}}}),
      this.prisma.fiscalPeriod.findFirst({where:{buildingId,status:'OPEN'},select:{id:true,year:true,month:true}}),
    ]);
    const rows=period?await this.prisma.journalLine.findMany({where:{entry:{periodId:period.id,buildingId,kind:'CHARGE',reversedBy:null},account:'receivable'},select:{unitId:true}}):[];
    return {payments,expenses,period,billed:new Set(rows.map(r=>r.unitId).filter(Boolean)).size};
  }

  chargeUnits(buildingId:string, db:Prisma.TransactionClient=this.prisma) {
    return db.unit.findMany({where:{buildingId},orderBy:{number:'asc'},select:{id:true,number:true,areaM2:true,block:true,_count:{select:{spots:{where:{active:true,kind:"UNIT"}}}}}});
  }

  async preview(buildingId:string,dto:Plan) {
    this.checkDeadline(dto);
    return calculate(await this.chargeUnits(buildingId),dto);
  }

  private checkDeadline(dto:Plan) {
    const maxDay = jalaliMonthLength(dto.year + Number(dto.month === 12), dto.month % 12 + 1);
    if (!Number.isInteger(dto.dueDay) || dto.dueDay < 1 || dto.dueDay > maxDay)
      throw new BadRequestException(`مهلت این ماه باید بین ۱ و ${faDigitsLocal(maxDay)} باشد`);
  }

  async issueMonthlyCharges(
    buildingId: string,
    dto: Plan,
    actorId: string,
  ) {
    this.checkDeadline(dto);
    const dueDate = statementDueDate(dto.year, dto.month, dto.dueDay);

    const results: { unitId: string; number: string; amountRial: string }[] = [];
    const periodId = await this.prisma.$transaction(async (tx) => {
      // the "already issued?" check and the inserts happen under one building lock: a double click cannot charge twice
      await lockBuildingLedger(tx, buildingId);
      const plan = calculate(await this.chargeUnits(buildingId,tx), dto);
      if ((dto.shares || dto.method || dto.previewId) && plan.previewId !== dto.previewId)
        throw new ConflictException('اطلاعات تغییر کرده است. پیش‌نمایش را دوباره بررسی کنید.');
      const period = await this.getOrCreateOpenPeriod(buildingId, dto.year, dto.month, tx);
      if (period.status !== 'OPEN') throw new ConflictException('دوره بسته است');
      const already = await tx.journalEntry.count({ where: { periodId: period.id, kind: 'CHARGE' } });
      if (already > 0) throw new ConflictException('شارژ این دوره قبلاً صادر شده است');
      // remembered so the month close uses the same due day the manager announced with the charge
      await tx.fiscalPeriod.update({ where: { id: period.id }, data: { dueDay: dto.dueDay } });
      for (const row of plan.rows) {
        const op=BigInt(row.operating), reserve=BigInt(row.reserve);
        if (op+reserve===0n) continue;
        const lines:LineInput[]=[];
        if (op) lines.push({fund:'OPERATING',account:'receivable',unitId:row.unitId,debitRial:op},{fund:'OPERATING',account:'charges',creditRial:op});
        if (reserve) lines.push({fund:'RESERVE',account:'receivable',unitId:row.unitId,debitRial:reserve},{fund:'RESERVE',account:'contributions',creditRial:reserve});
        await this.journal.post({buildingId,periodId:period.id,kind:'CHARGE',memo:'شارژ واحد '+row.number,lines,createdById:actorId,allocation:row},tx);
        results.push({unitId:row.unitId,number:row.number,amountRial:row.amountRial});
      }
      return period.id;
    }, {timeout: 120000});
    return { periodId, dueDate, units: results };
  }

  /**
   * Record an offline payment (maker–checker, like expenses: "no knot stands alone").
   * - Recorded by the accountant (or an admin): the accountant is the checker of payments, so it posts at once.
   * - Recorded by the manager: it waits as PENDING until an accountant confirms it (confirmPayment) or rejects it.
   *   Nothing reaches the journal or the unit's statements before that.
   */
  async recordPayment(
    buildingId: string,
    dto: { unitId: string; amountRial: string; bankReference: string; memo?: string },
    actorId: string,
    roles: readonly string[],
  ) {
    const amount = parseRial(dto.amountRial);
    if (amount <= 0n) throw new BadRequestException('مبلغ باید بزرگ‌تر از صفر باشد');
    const checker = roles.includes('ACCOUNTANT') || roles.includes('ADMIN');
    const id = await this.prisma.$transaction(async (tx) => {
      await lockBuildingLedger(tx, buildingId);
      const unit = await tx.unit.findFirst({ where: { id: dto.unitId, buildingId } });
      if (!unit) throw new NotFoundException('واحد پیدا نشد');
      const p = await tx.payment.create({
        data: { buildingId, unitId: unit.id, amountRial: rialToString(amount), bankReference: dto.bankReference, memo: dto.memo ?? null, makerId: actorId },
      });
      if (checker) await this.postPayment(tx, p.id, actorId, roles.includes('ACCOUNTANT') ? 'ACCOUNTANT' : 'ADMIN');
      return p.id;
    });
    return this.getPayment(buildingId, id);
  }

  /** The accountant confirms a payment the manager recorded; it is posted now. The maker cannot confirm their own. */
  async confirmPayment(buildingId: string, paymentId: string, checkerId: string, roles: readonly string[]) {
    await this.prisma.$transaction(async (tx) => {
      await lockBuildingLedger(tx, buildingId);
      const p = await tx.payment.findFirst({ where: { id: paymentId, buildingId } });
      if (!p) throw new NotFoundException('پرداخت پیدا نشد');
      if (p.status !== 'PENDING') throw new ConflictException('این پرداخت قبلاً تعیین تکلیف شده است');
      if (p.makerId === checkerId) throw new ForbiddenException('ثبت‌کننده نمی‌تواند پرداخت خودش را تأیید کند');
      await this.postPayment(tx, p.id, checkerId, roles.includes('ACCOUNTANT') ? 'ACCOUNTANT' : 'ADMIN');
    });
    await this.tellReporter(buildingId, paymentId, true);
    return this.getPayment(buildingId, paymentId);
  }

  /** A resident who reported a transfer hears the accountant's answer in the app. */
  private async tellReporter(buildingId: string, paymentId: string, ok: boolean) {
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { unit: { select: { number: true } } } });
    if (!p || p.source !== 'RESIDENT' || !this.inbox) return;
    const amount = (BigInt(p.amountRial.toString()) / 10n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    await this.inbox.toUsers(buildingId, [p.makerId], {
      kind: 'payment', refType: 'payment', refId: p.id, link: '/dues', urgent: !ok,
      title: ok ? `واریز شما تأیید شد و در دفتر نشست` : 'واریز شما تأیید نشد',
      body: ok ? `${faDigitsLocal(amount)} تومان · واحد ${faDigitsLocal(p.unit.number)} · پیگیری \u2066${p.bankReference}\u2069` : `${p.reason ?? ''} · پیگیری \u2066${p.bankReference}\u2069`,
    });
  }

  /** The accountant rejects a pending payment (e.g. not found on the bank statement), with a reason. */
  async rejectPayment(buildingId: string, paymentId: string, checkerId: string, reason: string) {
    if (!reason || reason.trim().length < 10) throw new BadRequestException('دلیل رد دست‌کم ۱۰ کاراکتر است');
    await this.prisma.$transaction(async (tx) => {
      await lockBuildingLedger(tx, buildingId);
      const p = await tx.payment.findFirst({ where: { id: paymentId, buildingId } });
      if (!p) throw new NotFoundException('پرداخت پیدا نشد');
      if (p.status !== 'PENDING') throw new ConflictException('این پرداخت قبلاً تعیین تکلیف شده است');
      if (p.makerId === checkerId) throw new ForbiddenException('ثبت‌کننده نمی‌تواند پرداخت خودش را رد کند');
      await tx.payment.update({ where: { id: p.id }, data: { status: 'REJECTED', checkerId, reason: reason.trim(), decidedAt: new Date() } });
    });
    await this.tellReporter(buildingId, paymentId, false);
    return this.getPayment(buildingId, paymentId);
  }

  async listPayments(buildingId: string, status?: 'PENDING' | 'POSTED' | 'REJECTED') {
    const rows = await this.prisma.payment.findMany({ where: { buildingId, ...(status ? { status } : {}) }, orderBy: { createdAt: 'desc' }, take: 200, include: PAYMENT_INCLUDE, omit: { receipt: true } });
    return rows.map(paymentView);
  }

  async getPayment(buildingId: string, id: string) {
    const p = await this.prisma.payment.findFirst({ where: { id, buildingId }, include: PAYMENT_INCLUDE, omit: { receipt: true } });
    if (!p) throw new NotFoundException('پرداخت پیدا نشد');
    return paymentView(p);
  }

  /**
   * Post a payment: Dr bank → Cr receivable:unit (OPERATING first, then RESERVE, then SPECIAL; overpayment stays as
   * credit). Call under lockBuildingLedger: the outstanding read, the entry and the statement refresh must see the
   * same state, so two payments at once cannot split against a stale balance or leave a stale status.
   */
  private async postPayment(tx: Prisma.TransactionClient, paymentId: string, checkerId: string, checkerRole: string) {
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { unit: true, maker: { select: { id: true } } } });
    const period = await tx.fiscalPeriod.findFirst({ where: { buildingId: p.buildingId, status: 'OPEN' }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
    if (!period) throw new ConflictException('دوره‌ی بازی وجود ندارد');

    const rows = await tx.journalLine.groupBy({
      by: ['fund'],
      where: { unitId: p.unitId, account: 'receivable' },
      _sum: { debitRial: true, creditRial: true },
    });
    const outstanding = new Map<'OPERATING' | 'RESERVE' | 'SPECIAL', bigint>();
    for (const r of rows) outstanding.set(r.fund, parseRial(r._sum.debitRial?.toString() ?? '0') - parseRial(r._sum.creditRial?.toString() ?? '0'));

    let left = parseRial(p.amountRial.toString());
    const lines: LineInput[] = [];
    for (const fund of ['OPERATING', 'RESERVE', 'SPECIAL'] as const) {
      const due = outstanding.get(fund) ?? 0n;
      if (due <= 0n || left <= 0n) continue;
      const take = due < left ? due : left;
      lines.push({ fund, account: 'bank', debitRial: take });
      lines.push({ fund, account: 'receivable', unitId: p.unitId, creditRial: take });
      left -= take;
    }
    if (left > 0n) {
      // overpayment stays as a credit on the unit's operating receivable
      lines.push({ fund: 'OPERATING', account: 'bank', debitRial: left });
      lines.push({ fund: 'OPERATING', account: 'receivable', unitId: p.unitId, creditRial: left });
    }
    const confirmedBy = p.makerId === checkerId ? `ثبت توسط ${checkerRole}` : `ثبت توسط مدیر · تأیید ${checkerRole}`;
    const entry = await this.journal.post(
      {
        buildingId: p.buildingId,
        periodId: period.id,
        kind: 'PAYMENT',
        memo: `${p.memo ?? 'پرداخت'} · واحد ${p.unit.number} · ${p.bankReference} · ${confirmedBy}`,
        lines,
        createdById: checkerId,
      },
      tx,
    );
    await tx.payment.update({ where: { id: p.id }, data: { status: 'POSTED', checkerId, entryId: entry.id, decidedAt: new Date() } });
    await refreshUnitStatements(tx, p.unitId);
    return entry;
  }
}

const PAYMENT_INCLUDE = {
  unit: { select: { id: true, number: true } },
  maker: { select: { id: true, displayName: true } },
  checker: { select: { id: true, displayName: true } },
  entry: { select: { id: true, seq: true, hash: true } },
} as const;

function paymentView(p: {
  id: string; amountRial: { toString(): string }; bankReference: string; memo: string | null; status: string; reason: string | null; createdAt: Date; decidedAt: Date | null;
  source: string; paidOn: Date | null; receiptMime: string | null;
  unit: { id: string; number: string }; maker: { id: string; displayName: string | null }; checker: { id: string; displayName: string | null } | null; entry: { id: string; seq: number; hash: string } | null;
}) {
  return {
    id: p.id,
    status: p.status,
    amountRial: p.amountRial.toString(),
    bankReference: p.bankReference,
    memo: p.memo,
    reason: p.reason,
    createdAt: p.createdAt,
    decidedAt: p.decidedAt,
    unit: p.unit,
    maker: p.maker,
    checker: p.checker,
    entry: p.entry,
    source: p.source,
    paidOn: p.paidOn,
    hasReceipt: !!p.receiptMime,
  };
}
