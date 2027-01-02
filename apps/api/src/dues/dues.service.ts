import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import { lockBuildingLedger } from '../common/locks.js';
import { parseRial, rialToString } from '../common/money.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { looksLike } from '../requests/requests.service.js';
import { PHOTO_MAX_BYTES, PHOTO_MIME } from '../requests/policy.js';
import { statementAllocation, sweepOverdue } from '../statements/statement-status.js';

const RESIDENT: Role[] = ['OWNER', 'TENANT', 'PROXY'];
const OFFICE: Role[] = ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'];
const DAY = 86_400_000;
/** a certificate is good for this long; a sale usually closes within a month */
export const CLEARANCE_DAYS = 30;
/** one debt reminder per unit per this many days, however often the button is pressed */
export const REMIND_EVERY_DAYS = 3;
/** no 0/O, 1/I/L: the code is read aloud and typed by a buyer */
const CODE_ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const toman = (rial: bigint) => faDigits((rial / 10n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','));

/** «حساب واحد»: residents report their own transfers, the office chases debts, owners take a no-debt certificate. */
@Injectable()
export class DuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  /** What a unit owes on the ledger right now (negative is credit). */
  async owed(unitId: string) {
    const r = await this.prisma.journalLine.aggregate({ where: { unitId, account: 'receivable' }, _sum: { debitRial: true, creditRial: true } });
    return parseRial(r._sum.debitRial?.toString() ?? '0') - parseRial(r._sum.creditRial?.toString() ?? '0');
  }

  // ---------- the resident's report of a transfer ----------

  /**
   * The resident says «I paid»: amount, bank tracking number, day, optional receipt photo. It waits as PENDING, exactly
   * like a payment the manager writes down, until the accountant confirms it against the bank statement.
   */
  async report(buildingId: string, input: { unitId?: string; statementId?: string; expectedOutstandingRial?: string; amountRial: string; bankReference: string; paidOn: string; memo?: string; receipt?: { mime: string; dataBase64: string } }, userId: string) {
    const unitId = await this.residentUnit(buildingId, userId, input.unitId);
    const amount = parseRial(input.amountRial);
    if (amount <= 0n) throw new BadRequestException('مبلغ باید بزرگ‌تر از صفر باشد');
    const ref = input.bankReference.trim();
    if (ref.length < 4) throw new BadRequestException('شمارهٔ پیگیری بانک را کامل بنویسید');
    const paidOn = new Date(input.paidOn);
    if (Number.isNaN(paidOn.getTime()) || paidOn.getTime() > Date.now() + DAY || paidOn.getTime() < Date.now() - 120 * DAY) throw new BadRequestException('روز واریز باید در چهار ماه گذشته باشد');
    // the same tracking number twice is almost always a double tap or a mistake
    const dup = await this.prisma.payment.findFirst({ where: { buildingId, bankReference: ref, status: { not: 'REJECTED' } } });
    if (dup) throw new ConflictException('این شمارهٔ پیگیری قبلاً ثبت شده است');
    let receipt: { receiptMime: string; receipt: Uint8Array<ArrayBuffer>; receiptSha256: string } | null = null;
    if (input.receipt) {
      if (!(PHOTO_MIME as readonly string[]).includes(input.receipt.mime)) throw new BadRequestException('رسید باید عکس JPG، PNG یا WebP باشد');
      const bytes = Buffer.from(input.receipt.dataBase64, 'base64');
      if (!bytes.length || bytes.length > PHOTO_MAX_BYTES || !looksLike(input.receipt.mime, bytes)) throw new BadRequestException('عکس رسید درست نیست یا خیلی بزرگ است');
      receipt = { receiptMime: input.receipt.mime, receipt: new Uint8Array(bytes), receiptSha256: createHash('sha256').update(bytes).digest('hex') };
    }
    const p = await this.prisma.$transaction(async (tx) => {
      if (input.statementId != null || input.expectedOutstandingRial != null) {
        if (!input.unitId || !input.statementId || !input.expectedOutstandingRial) {
          throw new BadRequestException('اطلاعات صورت‌حساب کامل نیست');
        }
        await lockBuildingLedger(tx, buildingId);
        const source = await tx.statement.findFirst({
          where: { id: input.statementId, buildingId, unitId, period: { publishedAt: { not: null } } },
          select: { id: true },
        });
        if (!source) throw new ForbiddenException('صورت‌حساب برای این واحد در دسترس نیست');
        const current = await statementAllocation(tx, unitId, source.id);
        if (!current || current.outstandingRial <= 0n || current.outstandingRial.toString() !== input.expectedOutstandingRial) {
          throw new ConflictException('مانده تغییر کرده است. صورت‌حساب را دوباره باز کنید.');
        }
      }
      const p = await tx.payment.create({
        data: { buildingId, unitId, amountRial: rialToString(amount), bankReference: ref, memo: input.memo?.trim() || 'گزارش واریز ساکن', makerId: userId, source: 'RESIDENT', paidOn, ...receipt },
        include: { unit: { select: { number: true } } },
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'payment.report', targetType: 'Payment', targetId: p.id, payload: { unitId, ...(input.statementId ? { statementId: input.statementId, expectedOutstandingRial: input.expectedOutstandingRial } : {}), amountRial: rialToString(amount), receipt: !!receipt } });
      return p;
    });
    await this.inbox.toRoles(buildingId, { in: ['ACCOUNTANT'] }, {
      kind: 'payment', refType: 'payment', refId: p.id, link: '/console/payments', title: `گزارش واریز واحد ${faDigits(p.unit.number)}`,
      body: `${toman(amount)} تومان · پیگیری \u2066${ref}\u2069${receipt ? ' · با رسید' : ''}`,
    });
    return this.view(p);
  }

  /** Every payment on the person's units, newest first, with the state of each. */
  async mine(buildingId: string, userId: string) {
    const units = await this.unitsOf(buildingId, userId);
    if (!units.length) return { units: [], payments: [], clearances: [] };
    const [payments, unitRows, clearances, ledger, bills] = await Promise.all([
      this.prisma.payment.findMany({ where: { unitId: { in: units } }, include: { unit: { select: { number: true } } }, omit: { receipt: true }, orderBy: { createdAt: 'desc' }, take: 40 }),
      this.prisma.unit.findMany({ where: { id: { in: units } }, select: { id: true, number: true } }),
      this.prisma.clearance.findMany({ where: { unitId: { in: units } }, include: { unit: { select: { number: true } } }, orderBy: { issuedAt: 'desc' }, take: 10 }),
      this.prisma.journalLine.findMany({where:{unitId:{in:units},account:'receivable',entry:{buildingId}},select:{unitId:true,debitRial:true,creditRial:true,entry:{select:{seq:true,createdAt:true,kind:true}}},orderBy:{entry:{seq:'desc'}}}),
      this.prisma.statement.findMany({where:{buildingId,unitId:{in:units},period:{publishedAt:{not:null}}},select:{id:true,unitId:true,status:true,dueDate:true,amountRial:true,period:{select:{year:true,month:true}}},orderBy:{dueDate:'desc'}}),
    ]);
    const withOwed = await Promise.all(unitRows.map(async (u) => ({ ...u, owedRial: rialToString(await this.owed(u.id)) })));
    return { units: withOwed, ledger, bills, payments: payments.map((p) => this.view(p)), clearances: clearances.map((c) => this.clearanceView(c)) };
  }

  async receipt(buildingId: string, paymentId: string, userId: string, roles: Role[]) {
    const p = await this.prisma.payment.findFirst({ where: { id: paymentId, buildingId }, select: { unitId: true, receipt: true, receiptMime: true } });
    if (!p || !p.receipt) throw new NotFoundException('رسیدی نیست');
    const office = roles.some((r) => OFFICE.includes(r));
    if (!office && !(await this.unitsOf(buildingId, userId)).includes(p.unitId)) throw new NotFoundException('رسیدی نیست');
    return { mime: p.receiptMime!, bytes: Buffer.from(p.receipt) };
  }

  // ---------- chasing debts ----------

  /** Units that owe money today, most owed first: the office's list for a call or a reminder. */
  async debtors(buildingId: string, roles: Role[]) {
    this.mustOffice(roles);
    await sweepOverdue(this.prisma, { buildingId });
    const rows = await this.prisma.journalLine.groupBy({ by: ['unitId'], where: { account: 'receivable', unit: { buildingId } }, _sum: { debitRial: true, creditRial: true } });
    const owing = rows.map((r) => ({ unitId: r.unitId!, owed: parseRial(r._sum.debitRial?.toString() ?? '0') - parseRial(r._sum.creditRial?.toString() ?? '0') })).filter((r) => r.unitId && r.owed > 0n);
    const units = await this.prisma.unit.findMany({ where: { id: { in: owing.map((o) => o.unitId) } }, select: { id: true, number: true, _count: { select: { memberships: { where: { role: { in: RESIDENT } } } } }, statements: { where: { status: 'OVERDUE' }, select: { dueDate: true }, orderBy: { dueDate: 'asc' } } } });
    const since = new Date(Date.now() - REMIND_EVERY_DAYS * DAY);
    const reminded = await this.prisma.notification.findMany({ where: { buildingId, kind: 'debt', refType: 'unit', refId: { in: owing.map((o) => o.unitId) }, createdAt: { gte: since } }, select: { refId: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
    return owing
      .sort((a, b) => (b.owed > a.owed ? 1 : b.owed < a.owed ? -1 : 0))
      .map((o) => {
        const u = units.find((x) => x.id === o.unitId)!;
        return { unitId: o.unitId, number: u.number, owedRial: rialToString(o.owed), overdue: u.statements.length, overdueSince: u.statements[0]?.dueDate ?? null, reachable: u._count.memberships > 0, remindedAt: reminded.find((r) => r.refId === o.unitId)?.createdAt ?? null };
      });
  }

  /** A polite reminder to every unit that owes and is overdue (or to chosen units), at most once in a few days each. */
  async remind(buildingId: string, unitIds: string[] | undefined, userId: string, roles: Role[]) {
    const list = (await this.debtors(buildingId, roles)).filter((d) => (unitIds?.length ? unitIds.includes(d.unitId) : d.overdue > 0));
    // a unit nobody has joined yet cannot be told in the app; the office sees it as «no one to tell»
    const unreachable = list.filter((d) => !d.reachable).length;
    const due = list.filter((d) => d.reachable && !d.remindedAt);
    const building = await this.prisma.building.findUniqueOrThrow({ where: { id: buildingId }, select: { name: true } });
    let people = 0;
    for (const d of due) {
      // a debt is the owner's and the payer's business: tell everyone on the unit
      const ms = await this.prisma.membership.findMany({ where: { buildingId, unitId: d.unitId, role: { in: RESIDENT } }, select: { userId: true } });
      people += await this.inbox.toUsers(buildingId, ms.map((m) => m.userId), {
        kind: 'debt', refType: 'unit', refId: d.unitId, link: '/dues', urgent: false,
        title: `یادآوری شارژ واحد ${faDigits(d.number)}`,
        body: `مانده: ${toman(parseRial(d.owedRial))} تومان. اگر پرداخت کرده‌اید، از «گزارش واریز» خبر دهید.`,
        sms: `اُرُسی · ${building.name}: مانده شارژ واحد ${faDigits(d.number)} ${toman(parseRial(d.owedRial))} تومان است.`,
      });
    }
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'dues.remind', targetType: 'Building', targetId: buildingId, payload: { units: due.length, skipped: list.length - due.length - unreachable, unreachable } });
    return { reminded: due.length, skipped: list.length - due.length - unreachable, unreachable, people };
  }

  // ---------- no-debt certificate ----------

  async issueClearance(buildingId: string, input: { unitId?: string; purpose?: string }, userId: string, roles: Role[]) {
    const office = roles.some((r) => r === 'MANAGER' || r === 'ACCOUNTANT' || r === 'ADMIN');
    let unitId: string;
    if (office && input.unitId) {
      const u = await this.prisma.unit.findFirst({ where: { id: input.unitId, buildingId } });
      if (!u) throw new NotFoundException('واحد پیدا نشد');
      unitId = u.id;
    } else {
      // tenants live there but do not sell it: the certificate is the owner's (or their proxy's)
      const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, role: { in: ['OWNER', 'PROXY'] }, unitId: { not: null } }, select: { unitId: true } });
      const own = [...new Set(ms.map((m) => m.unitId!))];
      if (!own.length) throw new ForbiddenException('گواهی عدم بدهی را مالک یا نمایندهٔ او می‌گیرد');
      if (input.unitId && !own.includes(input.unitId)) throw new ForbiddenException('این واحد مال شما نیست');
      if (!input.unitId && own.length > 1) throw new BadRequestException('واحد را انتخاب کنید');
      unitId = input.unitId ?? own[0];
    }
    const c = await this.prisma.$transaction(async (tx) => {
      await lockBuildingLedger(tx, buildingId);
      const r = await tx.journalLine.aggregate({ where: { unitId, account: 'receivable' }, _sum: { debitRial: true, creditRial: true } });
      const owed = parseRial(r._sum.debitRial?.toString() ?? '0') - parseRial(r._sum.creditRial?.toString() ?? '0');
      if (owed > 0n) throw new ConflictException(`این واحد ${toman(owed)} تومان بدهی دارد؛ بعد از تسویه گواهی صادر می‌شود`);
      const pending = await tx.payment.count({ where: { unitId, status: 'PENDING' } });
      const last = await tx.clearance.findFirst({ where: { buildingId }, orderBy: { number: 'desc' }, select: { number: true } });
      const head = await tx.journalEntry.findFirst({ where: { buildingId }, orderBy: { seq: 'desc' }, select: { hash: true } });
      const code = Array.from({ length: 8 }, () => CODE_ABC[randomInt(CODE_ABC.length)]).join('');
      const c = await tx.clearance.create({
        data: { buildingId, unitId, number: (last?.number ?? 0) + 1, code, balanceRial: rialToString(owed), ledgerHash: head?.hash ?? null, purpose: input.purpose?.trim() || null, issuedToId: userId, validUntil: new Date(Date.now() + CLEARANCE_DAYS * DAY) },
        include: { unit: { select: { number: true } } },
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'clearance.issue', targetType: 'Clearance', targetId: c.id, payload: { unitId, balanceRial: rialToString(owed), pending } });
      return c;
    });
    await this.inbox.toRoles(buildingId, { in: ['MANAGER'] }, { kind: 'clearance', refType: 'clearance', refId: c.id, link: `/c/${c.code}`, title: `گواهی عدم بدهی واحد ${faDigits(c.unit.number)} صادر شد`, body: c.purpose ?? undefined }, undefined, userId);
    return this.clearanceView(c);
  }

  /** The public check: building, unit, dates, still valid or not. Nothing about people or money. */
  async verifyClearance(code: string) {
    const c = await this.prisma.clearance.findUnique({ where: { code: code.trim().toUpperCase() }, include: { building: { select: { name: true } }, unit: { select: { number: true } } } });
    if (!c) return { valid: false as const };
    return { valid: c.validUntil > new Date(), found: true as const, building: c.building.name, unit: c.unit.number, number: c.number, issuedAt: c.issuedAt, validUntil: c.validUntil, ledgerHash: c.ledgerHash };
  }

  // ---------- internals ----------

  private mustOffice(roles: Role[]) {
    if (!roles.some((r) => OFFICE.includes(r))) throw new ForbiddenException('این بخش برای مدیر و حسابدار است');
  }

  private async unitsOf(buildingId: string, userId: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, unitId: { not: null }, role: { in: RESIDENT } }, select: { unitId: true } });
    return [...new Set(ms.map((m) => m.unitId!))];
  }

  private async residentUnit(buildingId: string, userId: string, unitId?: string) {
    const units = await this.unitsOf(buildingId, userId);
    if (!units.length) throw new ForbiddenException('این کار برای ساکنان واحدهاست');
    if (unitId) {
      if (!units.includes(unitId)) throw new ForbiddenException('این واحد مال شما نیست');
      return unitId;
    }
    if (units.length > 1) throw new BadRequestException('واحد را انتخاب کنید');
    return units[0];
  }

  private view(p: { id: string; amountRial: { toString(): string }; bankReference: string; memo: string | null; status: string; reason: string | null; source: string; paidOn: Date | null; receiptMime: string | null; createdAt: Date; decidedAt: Date | null; unit: { number: string } }) {
    return { id: p.id, amountRial: p.amountRial.toString(), bankReference: p.bankReference, memo: p.memo, status: p.status, reason: p.reason, source: p.source, paidOn: p.paidOn, hasReceipt: !!p.receiptMime, createdAt: p.createdAt, decidedAt: p.decidedAt, unit: p.unit.number };
  }

  private clearanceView(c: { id: string; number: number; code: string; balanceRial: { toString(): string }; purpose: string | null; issuedAt: Date; validUntil: Date; ledgerHash: string | null; unit: { number: string } }) {
    return { id: c.id, number: c.number, code: c.code, balanceRial: c.balanceRial.toString(), purpose: c.purpose, issuedAt: c.issuedAt, validUntil: c.validUntil, valid: c.validUntil > new Date(), ledgerHash: c.ledgerHash, unit: c.unit.number };
  }
}
