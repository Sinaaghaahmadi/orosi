import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { faDigits as faDigitsLocal, jalaliMonthLength, periodLabel, statementDueDate } from '../common/jalali.js';
import { lockBuildingLedger } from '../common/locks.js';
import type { Prisma } from '../generated/prisma/client.js';
import { allocateByWeight, parseRial, rialToString } from '../common/money.js';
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

  /** Return the live unit inputs needed to prepare a charge allocation. */
  async chargeAllocationUnits(buildingId: string) {
    const [units, parking] = await Promise.all([
      this.prisma.unit.findMany({ where: { buildingId }, orderBy: { number: 'asc' }, select: { id: true, number: true, areaM2: true, residentCount: true } }),
      this.prisma.parkingSpot.groupBy({ by: ['unitId'], where: { buildingId, active: true, kind: 'UNIT', unitId: { not: null } }, _count: { _all: true } }),
    ]);
    const parkingCounts = new Map(parking.map((p) => [p.unitId!, p._count._all]));
    return units.map((u) => ({ id: u.id, number: u.number, areaM2: u.areaM2.toString(), residentCount: u.residentCount, activeParkingSpots: parkingCounts.get(u.id) ?? 0 }));
  }

  /** Calculate the exact unit shares without writing a period or journal entry. */
  private calculateMonthlyChargeShares(
    units: { id: string; number: string; areaM2: { toString(): string }; residentCount: number | null; activeParkingSpots: number }[],
    buildingId: string,
    dto: { year: number; month: number; operatingTotalRial: string; reservePerUnitRial: string; dueDay: number; allocationComponents?: { method: string; percent: number; unitValues?: Record<string, string> }[] },
  ) {
    const operatingTotal = parseRial(dto.operatingTotalRial);
    if (operatingTotal <= 0n || operatingTotal % 10n !== 0n) throw new BadRequestException('جمع هزینه جاری باید مبلغی مثبت و به تومان کامل باشد');
    const reserve = parseRial(dto.reservePerUnitRial);
    if (reserve < 0n || reserve % 10n !== 0n) throw new BadRequestException('سهم صندوق ذخیره باید صفر یا مبلغ مثبت به تومان کامل باشد');
    const components = dto.allocationComponents?.length ? dto.allocationComponents : [{ method: 'AREA', percent: 100 }];
    if (components.length > 5 || components.some((c) => !['AREA', 'EQUAL', 'PERSON', 'PARKING', 'USAGE'].includes(c.method) || !Number.isInteger(c.percent) || c.percent < 1 || c.percent > 100) || components.reduce((a, c) => a + c.percent, 0) !== 100) {
      throw new BadRequestException('روش‌های تقسیم باید بین ۱ تا ۵ مورد و مجموع سهم آن‌ها دقیقاً ۱۰۰ درصد باشد');
    }

    const operatingToman = operatingTotal / 10n;
    const componentTotals = allocateByWeight(operatingToman, components.map((c) => BigInt(c.percent)));
    const perUnitOperating = units.map(() => 0n);
    const perUnitBreakdown = units.map(() => [] as { method: string; percent: number; amountRial: bigint }[]);
    const validUnitIds = new Set(units.map((u) => u.id));

    components.forEach((component, componentIndex) => {
      let weights: bigint[];
      if (component.method === 'AREA') {
        weights = units.map((u) => BigInt(Math.round(Number(u.areaM2) * 100)));
      } else if (component.method === 'EQUAL') {
        weights = units.map(() => 1n);
      } else if (component.method === 'PARKING') {
        weights = units.map((u) => BigInt(u.activeParkingSpots));
      } else {
        const values = component.unitValues ?? {};
        if (Object.keys(values).some((id) => !validUnitIds.has(id))) throw new BadRequestException('شناسه واحد در روش تقسیم معتبر نیست');
        weights = units.map((u) => {
          const raw = values[u.id] ?? (component.method === 'PERSON' && u.residentCount !== null ? String(u.residentCount) : undefined);
          if (typeof raw !== 'string' || !/^[0-9]{1,12}([.][0-9]{1,3})?$/.test(raw)) {
            throw new BadRequestException(component.method === 'PERSON' ? 'تعداد نفرات را در اطلاعات واحدها ثبت کنید یا برای همه واحدها وارد کنید' : 'میزان مصرف باید برای تمام واحدها مشخص شود');
          }
          if (component.method === 'PERSON' && !/^[0-9]{1,6}$/.test(raw)) throw new BadRequestException('تعداد نفرات هر واحد باید عدد صحیح باشد');
          const [whole, fraction = ''] = raw.split('.');
          return BigInt(whole + fraction.padEnd(3, '0'));
        });
      }
      if (weights.every((w) => w === 0n)) {
        const label = component.method === 'PARKING' ? 'جای پارک فعال' : component.method === 'PERSON' ? 'تعداد نفرات' : component.method === 'USAGE' ? 'میزان مصرف' : 'متراژ';
        throw new BadRequestException('برای روش «' + label + '» هیچ وزن مثبتی ثبت نشده است');
      }
      const sharesToman = allocateByWeight(componentTotals[componentIndex], weights);
      sharesToman.forEach((share, i) => {
        const amountRial = share * 10n;
        perUnitOperating[i] += amountRial;
        perUnitBreakdown[i].push({ method: component.method, percent: component.percent, amountRial });
      });
    });

    const dueDate = statementDueDate(dto.year, dto.month, dto.dueDay);
    const next = dto.month === 12 ? { year: dto.year + 1, month: 1 } : { year: dto.year, month: dto.month + 1 };
    const appliedDueDay = Math.min(Math.max(1, dto.dueDay), jalaliMonthLength(next.year, next.month));
    const rows = units.map((u, i) => ({ unitId: u.id, number: u.number, operatingRial: perUnitOperating[i], reserveRial: reserve, amountRial: perUnitOperating[i] + reserve,
      breakdown: perUnitBreakdown[i] }));
    const previewHash = createHash('sha256').update(JSON.stringify({ buildingId, year: dto.year, month: dto.month, operatingTotalRial: operatingTotal.toString(), reservePerUnitRial: reserve.toString(), dueDay: dto.dueDay,
      components: components.map((c) => ({ method: c.method, percent: c.percent, unitValues: c.unitValues ?? null })),
      units: units.map((u) => ({ id: u.id, number: u.number, areaM2: u.areaM2.toString(), residentCount: u.residentCount, activeParkingSpots: u.activeParkingSpots })) })).digest('hex');
    return { dueDate, requestedDueDay: dto.dueDay, appliedDueDay, dueDayAdjusted: appliedDueDay !== dto.dueDay,
      operatingTotalRial: operatingTotal, reserveTotalRial: reserve * BigInt(units.length), totalRial: operatingTotal + reserve * BigInt(units.length), previewHash, rows };
  }

  /** A read-only preview: no period, statement, payment or journal row is created. */
  async previewMonthlyCharges(buildingId: string, dto: { year: number; month: number; operatingTotalRial: string; reservePerUnitRial: string; dueDay: number; allocationComponents?: { method: string; percent: number; unitValues?: Record<string, string> }[] }) {
    const [rawUnits, parking] = await Promise.all([
      this.prisma.unit.findMany({ where: { buildingId }, orderBy: { number: 'asc' } }),
      this.prisma.parkingSpot.groupBy({ by: ['unitId'], where: { buildingId, active: true, kind: 'UNIT', unitId: { not: null } }, _count: { _all: true } }),
    ]);
    if (rawUnits.length === 0) throw new BadRequestException('ساختمان هنوز واحدی ندارد');
    const parkingCounts = new Map(parking.map((p) => [p.unitId!, p._count._all]));
    const units = rawUnits.map((u) => ({ ...u, activeParkingSpots: parkingCounts.get(u.id) ?? 0 }));
    const calc = this.calculateMonthlyChargeShares(units, buildingId, dto);
    return { dueDate: calc.dueDate, requestedDueDay: calc.requestedDueDay, appliedDueDay: calc.appliedDueDay, dueDayAdjusted: calc.dueDayAdjusted, previewHash: calc.previewHash,
      operatingTotalRial: calc.operatingTotalRial.toString(), reserveTotalRial: calc.reserveTotalRial.toString(), totalRial: calc.totalRial.toString(),
      units: calc.rows.map((u) => ({ unitId: u.unitId, number: u.number, operatingRial: u.operatingRial.toString(), reserveRial: u.reserveRial.toString(), amountRial: u.amountRial.toString(),
        breakdown: u.breakdown.map((b) => ({ method: b.method, percent: b.percent, amountRial: b.amountRial.toString() })) })) };
  }

  /**
   * One CHARGE entry per unit: operating share by area (allocated exactly), reserve contribution equal per unit.
   * Dr receivable:unit → Cr charges (OPERATING); Dr receivable:unit → Cr contributions (RESERVE).
   */
  async issueMonthlyCharges(
    buildingId: string,
    dto: { year: number; month: number; operatingTotalRial: string; reservePerUnitRial: string; dueDay: number; previewHash?: string; allocationComponents?: { method: string; percent: number; unitValues?: Record<string, string> }[] },
    actorId: string,
  ) {
    const results: { unitId: string; number: string; amountRial: string }[] = [];
    let dueDate = new Date(0);
    const periodId = await this.prisma.$transaction(async (tx) => {
      // Serialize ledger issuance and freeze the building/unit snapshot until the journal rows are committed.
      await lockBuildingLedger(tx, buildingId);
      await tx.$queryRaw`SELECT "id" FROM "Building" WHERE "id" = ${buildingId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Unit" WHERE "buildingId" = ${buildingId} FOR SHARE`;
      await tx.$queryRaw`SELECT "id" FROM "ParkingSpot" WHERE "buildingId" = ${buildingId} FOR SHARE`;
      const rawUnits = await tx.unit.findMany({ where: { buildingId }, orderBy: { number: 'asc' } });
      if (rawUnits.length === 0) throw new BadRequestException('ساختمان هنوز واحدی ندارد');
      const parking = await tx.parkingSpot.groupBy({ by: ['unitId'], where: { buildingId, active: true, kind: 'UNIT', unitId: { not: null } }, _count: { _all: true } });
      const parkingCounts = new Map(parking.map((p) => [p.unitId!, p._count._all]));
      const units = rawUnits.map((u) => ({ ...u, activeParkingSpots: parkingCounts.get(u.id) ?? 0 }));
      const calc = this.calculateMonthlyChargeShares(units, buildingId, dto);
      if (dto.previewHash && dto.previewHash !== calc.previewHash) throw new ConflictException('اطلاعات واحدها یا مبالغ از زمان پیش‌نمایش تغییر کرده‌اند؛ پیش‌نمایش را دوباره بگیرید');
      dueDate = calc.dueDate;
      const period = await this.getOrCreateOpenPeriod(buildingId, dto.year, dto.month, tx);
      if (period.status !== 'OPEN') throw new ConflictException('دوره بسته است');
      const already = await tx.journalEntry.count({ where: { periodId: period.id, kind: 'CHARGE' } });
      if (already > 0) throw new ConflictException('شارژ این دوره قبلاً صادر شده است');
      // remembered so the month close uses the same due day the manager announced with the charge
      await tx.fiscalPeriod.update({ where: { id: period.id }, data: { dueDay: dto.dueDay } });
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const lines: LineInput[] = [
          { fund: 'OPERATING', account: 'receivable', unitId: u.id, debitRial: calc.rows[i].operatingRial },
          { fund: 'OPERATING', account: 'charges', creditRial: calc.rows[i].operatingRial },
        ];
        if (calc.rows[i].reserveRial > 0n) {
          lines.push({ fund: 'RESERVE', account: 'receivable', unitId: u.id, debitRial: calc.rows[i].reserveRial });
          lines.push({ fund: 'RESERVE', account: 'contributions', creditRial: calc.rows[i].reserveRial });
        }
        await this.journal.post(
          { buildingId, periodId: period.id, kind: 'CHARGE', memo: `شارژ واحد ${u.number}`, lines, createdById: actorId },
          tx,
        );
        results.push({ unitId: u.id, number: u.number, amountRial: rialToString(calc.rows[i].amountRial) });
      }
      return period.id;
    });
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
