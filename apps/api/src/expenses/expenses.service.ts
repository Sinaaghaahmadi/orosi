import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AuditService } from '../common/audit.service.js';
import { lockBuildingLedger } from '../common/locks.js';
import { parseRial, rialToString, tomanFa } from '../common/money.js';
import type { EvidenceKind, ExpenseBand, ExpenseStatus, Fund } from '../generated/prisma/enums.js';
import { JournalService } from '../journal/journal.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { faDigits } from '../common/jalali.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readDoc } from '../common/files.js';

/** Approval policy (D-47/51). Thresholds in rials; configurable per building later. */
export const BANDS = {
  A: { maxRial: 20_000_000n * 10n, approvals: 1, approverRoles: ['MANAGER', 'BOARD'] as const, quotes: 0 }, // ≤ 20M toman
  B: { maxRial: 100_000_000n * 10n, approvals: 1, approverRoles: ['BOARD'] as const, quotes: 1 }, // ≤ 100M toman
  C: { maxRial: null, approvals: 2, approverRoles: ['BOARD'] as const, quotes: 2 }, // above: 2 of 3 + 2 quotes
};

/** Evidence with what is known of its file, never the bytes. */
const EVIDENCE = { include: { file: { select: { mime: true, size: true } } }, orderBy: { createdAt: 'asc' as const } };

const FUND_FA: Record<Fund, string> = { OPERATING: 'جاری', RESERVE: 'ذخیره', SPECIAL: 'ویژه' };

export function bandFor(amountRial: bigint): ExpenseBand {
  if (amountRial <= BANDS.A.maxRial) return 'A';
  if (amountRial <= BANDS.B.maxRial) return 'B';
  return 'C';
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly journal: JournalService,
    private readonly audit: AuditService,
    @Optional() private readonly inbox?: InboxService,
  ) {}

  async list(buildingId: string, status?: ExpenseStatus) {
    const rows = await this.prisma.expense.findMany({
      where: { buildingId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      include: { evidence: EVIDENCE, approvals: { include: { approver: { select: { id: true, displayName: true } } } }, maker: { select: { id: true, displayName: true } } },
    });
    return rows.map((e) => this.view(e));
  }

  async get(buildingId: string, id: string) {
    const e = await this.prisma.expense.findFirst({
      where: { id, buildingId },
      include: { evidence: EVIDENCE, approvals: { include: { approver: { select: { id: true, displayName: true } } } }, maker: { select: { id: true, displayName: true } }, entry: { select: { id: true, seq: true, hash: true } } },
    });
    if (!e) throw new NotFoundException('هزینه پیدا نشد');
    return this.view(e);
  }

  /** Maker creates the expense. Evidence is required: an invoice always, quotes per band. */
  async create(
    buildingId: string,
    input: { title: string; vendor?: string; category: string; fund: Fund; amountRial: string; evidence: { kind: EvidenceKind; fileKey: string; sha256: string }[] },
    makerId: string,
  ) {
    const amount = parseRial(input.amountRial);
    if (amount <= 0n) throw new BadRequestException('مبلغ باید بزرگ‌تر از صفر باشد');
    const band = bandFor(amount);
    const invoices = input.evidence.filter((v) => v.kind === 'INVOICE').length;
    const quotes = input.evidence.filter((v) => v.kind === 'QUOTE').length;
    if (invoices < 1) throw new BadRequestException('فاکتور الزامی است');
    if (quotes < BANDS[band].quotes) throw new BadRequestException(`برای این مبلغ ${BANDS[band].quotes} پیش‌فاکتور لازم است`);

    // insufficient-fund guard: the fund must cover the amount today
    const funds = await this.journal.fundBalances(buildingId);
    if (parseRial(funds[input.fund]) < amount) throw new ConflictException('موجودی صندوق برای این هزینه کافی نیست');

    return this.prisma.$transaction(async (tx) => {
      const e = await tx.expense.create({
        data: { buildingId, title: input.title, vendor: input.vendor, category: input.category, fund: input.fund, amountRial: rialToString(amount), band, makerId, evidence: { create: input.evidence } },
        include: { evidence: EVIDENCE, approvals: true, maker: { select: { id: true, displayName: true } } },
      });
      await this.audit.record(tx, { buildingId, actorId: makerId, action: 'expense.create', targetType: 'Expense', targetId: e.id, payload: { band, amountRial: rialToString(amount) } });
      // the people who can approve it hear at once; the maker is never one of them
      await this.inbox?.toRoles(buildingId, { in: [...BANDS[band].approverRoles] }, {
        kind: 'expense', refType: 'expense', refId: e.id, link: `/console/expenses/${e.id}`, urgent: band === 'C',
        title: `هزینهٔ تازه منتظر تأیید شما: ${e.title}`,
        body: `${tomanFa(amount)} تومان از صندوق ${FUND_FA[input.fund]} · سطح ${band}${BANDS[band].approvals > 1 ? ` · ${faDigits(BANDS[band].approvals)} امضا لازم است` : ''}`,
      }, tx, makerId);
      return this.view(e);
    });
  }

  /** Checker decides. The maker can never approve their own expense ("no knot stands alone"). */
  async decide(buildingId: string, id: string, approverId: string, approverRoles: readonly string[], decision: 'APPROVED' | 'REJECTED', reason?: string) {
    if (decision === 'REJECTED' && (!reason || reason.trim().length < 10)) throw new BadRequestException('دلیل رد دست‌کم ۱۰ کاراکتر است');

    await this.prisma.$transaction(async (tx) => {
      // Lock the expense row, then read it and its approvals: two checkers deciding at once are serialized,
      // so the second one sees the first one's approval (and a reject can never land on a posted expense).
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Expense" WHERE "id" = ${id} AND "buildingId" = ${buildingId} FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundException('هزینه پیدا نشد');
      const e = await tx.expense.findUniqueOrThrow({ where: { id }, include: { approvals: true } });
      if (e.status !== 'PENDING') throw new ConflictException('این هزینه قبلاً تعیین تکلیف شده است');
      if (e.makerId === approverId) throw new ForbiddenException('ثبت‌کننده نمی‌تواند هزینه‌ی خودش را تأیید کند');
      if (e.approvals.some((a) => a.approverId === approverId)) throw new ConflictException('تصمیم شما قبلاً ثبت شده است');
      const policy = BANDS[e.band];
      const eligible = approverRoles.some((r) => (policy.approverRoles as readonly string[]).includes(r)) || approverRoles.includes('ADMIN');
      if (!eligible) throw new ForbiddenException('این نقش برای این سطح هزینه تأییدکننده نیست');

      await tx.approval.create({ data: { expenseId: e.id, approverId, decision, reason } });
      await this.audit.record(tx, { buildingId, actorId: approverId, action: `expense.${decision.toLowerCase()}`, targetType: 'Expense', targetId: e.id, payload: { reason: reason ?? null } });

      if (decision === 'REJECTED') {
        await tx.expense.update({ where: { id: e.id }, data: { status: 'REJECTED' } });
        await this.inbox?.toUsers(buildingId, [e.makerId], { kind: 'expense', refType: 'expense', refId: e.id, link: `/console/expenses/${e.id}`, urgent: true, title: `هزینهٔ «${e.title}» رد شد`, body: reason ?? null }, tx);
        return;
      }
      const approvals = e.approvals.filter((a) => a.decision === 'APPROVED').length + 1;
      if (approvals < policy.approvals) return;

      // final approval → post Dr expense:category / Cr bank in the earliest open period.
      // The fund is checked again here, under the building ledger lock: the check at creation only says the money
      // was there then. Two expenses created against the same balance must not both be paid out of it.
      await lockBuildingLedger(tx, buildingId);
      const funds = await this.journal.fundBalances(buildingId, tx);
      if (parseRial(funds[e.fund]) < parseRial(e.amountRial.toString())) {
        throw new ConflictException(`موجودی صندوق ${FUND_FA[e.fund]} برای پرداخت این هزینه کافی نیست؛ تأیید ثبت نشد`);
      }
      const period = await tx.fiscalPeriod.findFirst({ where: { buildingId, status: 'OPEN' }, orderBy: [{ year: 'asc' }, { month: 'asc' }] });
      if (!period) throw new ConflictException('دوره‌ی بازی برای ثبت هزینه وجود ندارد');
      const entry = await this.journal.post(
        {
          buildingId,
          periodId: period.id,
          kind: 'EXPENSE',
          memo: `${e.title}${e.vendor ? ' · ' + e.vendor : ''}`,
          createdById: approverId,
          lines: [
            { fund: e.fund, account: `expense:${e.category}`, debitRial: e.amountRial.toString() },
            { fund: e.fund, account: 'bank', creditRial: e.amountRial.toString() },
          ],
        },
        tx,
      );
      await tx.expense.update({ where: { id: e.id }, data: { status: 'POSTED', entryId: entry.id } });
      await this.inbox?.toUsers(buildingId, [e.makerId], { kind: 'expense', refType: 'expense', refId: e.id, link: `/console/expenses/${e.id}`, title: `هزینهٔ «${e.title}» تأیید و در دفتر ثبت شد`, body: `سند #${faDigits(entry.seq)}` }, tx);
    });
    // read after commit so the response reflects the committed state
    return this.get(buildingId, id);
  }

  /**
   * The file behind a piece of evidence, uploaded once by whoever recorded the expense (or the manager). Its SHA-256 must
   * equal the fingerprint declared with the expense, so approvers and residents see exactly what was promised.
   */
  async attachFile(buildingId: string, expenseId: string, evidenceId: string, input: { mime: string; dataBase64: string }, userId: string, roles: string[]) {
    const v = await this.prisma.evidence.findFirst({ where: { id: evidenceId, expenseId, expense: { buildingId } }, include: { expense: { select: { makerId: true } }, file: { select: { evidenceId: true } } } });
    if (!v) throw new NotFoundException('سند پیدا نشد');
    if (v.expense.makerId !== userId && !roles.some((r) => r === 'MANAGER' || r === 'ADMIN')) throw new ForbiddenException('فقط ثبت‌کنندهٔ هزینه یا مدیر فایل سند را بارگذاری می‌کند');
    if (v.file) throw new ConflictException('فایل این سند قبلاً بارگذاری شده است');
    const doc = readDoc(input);
    if (doc.sha256 !== v.sha256) throw new BadRequestException('این فایل با اثر انگشت ثبت‌شده برای سند یکی نیست');
    await this.prisma.$transaction(async (tx) => {
      await tx.evidenceFile.create({ data: { evidenceId, mime: doc.mime, bytes: new Uint8Array(doc.bytes), size: doc.bytes.length, uploadedById: userId } });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'expense.evidence.file', targetType: 'Evidence', targetId: evidenceId, payload: { expenseId, mime: doc.mime, size: doc.bytes.length } });
    });
    return this.get(buildingId, expenseId);
  }

  /** Anyone in the building may see the papers behind its spending, as they may see the spending itself. */
  async file(buildingId: string, expenseId: string, evidenceId: string) {
    const f = await this.prisma.evidenceFile.findFirst({ where: { evidenceId, evidence: { expenseId, expense: { buildingId } } }, select: { mime: true, bytes: true } });
    if (!f) throw new NotFoundException('فایل سند پیدا نشد');
    return { mime: f.mime, bytes: Buffer.from(f.bytes) };
  }

  private view(e: {
    id: string; title: string; vendor: string | null; category: string; fund: Fund; amountRial: { toString(): string }; band: ExpenseBand; status: string; createdAt: Date;
    maker: { id: string; displayName: string | null };
    evidence: { id: string; kind: EvidenceKind; sha256: string; fileKey: string; createdAt: Date; file?: { mime: string; size: number } | null }[];
    approvals: { id: string; decision: string; reason: string | null; createdAt: Date; approver?: { id: string; displayName: string | null } }[];
    entry?: { id: string; seq: number; hash: string } | null;
  }) {
    const policy = BANDS[e.band];
    return {
      id: e.id,
      title: e.title,
      vendor: e.vendor,
      category: e.category,
      fund: e.fund,
      amountRial: e.amountRial.toString(),
      band: e.band,
      status: e.status,
      createdAt: e.createdAt,
      maker: e.maker,
      evidence: e.evidence.map((v) => ({ id: v.id, kind: v.kind, sha256: v.sha256, name: fileName(v.fileKey), createdAt: v.createdAt, mime: v.file?.mime ?? null, size: v.file?.size ?? null })),
      approvals: e.approvals.map((a) => ({ id: a.id, decision: a.decision, reason: a.reason, createdAt: a.createdAt, approver: a.approver ?? null })),
      policy: { required: policy.approvals, received: e.approvals.filter((a) => a.decision === 'APPROVED').length, quotesRequired: policy.quotes, approverRoles: policy.approverRoles },
      entry: e.entry ?? null,
    };
  }
}

/** The name the maker's file had, from the key recorded with the evidence (upload/<name> or seed/<name>). */
function fileName(key: string): string {
  return key.replace(/^[a-z]+\//, '').replace(/_+$/, '');
}
