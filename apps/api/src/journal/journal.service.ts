import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../common/audit.service.js';
import { chainHash } from '../common/hash.js';
import { lockBuildingLedger } from '../common/locks.js';
import { parseRial, rialToString, type Rial } from '../common/money.js';
import type { EntryKind, Fund, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface LineInput {
  fund: Fund;
  account: string;
  unitId?: string | null;
  debitRial?: Rial | string;
  creditRial?: Rial | string;
}

export interface PostEntryInput {
  buildingId: string;
  periodId: string;
  kind: EntryKind;
  memo: string;
  lines: LineInput[];
  createdById?: string | null;
  reversesId?: string | null;
}

/** Pure check used by the service and by tests: every fund must balance, every line one-sided. */
export function assertBalanced(lines: LineInput[]): Map<Fund, Rial> {
  if (lines.length < 2) throw new BadRequestException('یک سند دست‌کم دو ردیف دارد');
  const perFund = new Map<Fund, Rial>();
  for (const l of lines) {
    const d = parseRial(l.debitRial ?? 0n);
    const c = parseRial(l.creditRial ?? 0n);
    if (d < 0n || c < 0n) throw new BadRequestException('مبلغ منفی مجاز نیست');
    if ((d > 0n && c > 0n) || (d === 0n && c === 0n)) throw new BadRequestException('هر ردیف یا بدهکار است یا بستانکار');
    perFund.set(l.fund, (perFund.get(l.fund) ?? 0n) + d - c);
  }
  for (const [fund, diff] of perFund) {
    if (diff !== 0n) throw new BadRequestException(`سند در صندوق ${fund} تراز نیست`);
  }
  return perFund;
}

@Injectable()
export class JournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Append a balanced, hash-chained entry. The period must be OPEN. Never updates an existing entry. */
  async post(input: PostEntryInput, tx?: Prisma.TransactionClient) {
    assertBalanced(input.lines);
    const run = async (t: Prisma.TransactionClient) => {
      // one writer per building: the period check, the seq and the hash chain below must see committed state
      await lockBuildingLedger(t, input.buildingId);
      const period = await t.fiscalPeriod.findUnique({ where: { id: input.periodId } });
      if (!period || period.buildingId !== input.buildingId) throw new NotFoundException('دوره پیدا نشد');
      if (period.status !== 'OPEN') throw new ConflictException('این دوره بسته شده است؛ اصلاح فقط با سند معکوس در دوره‌ی باز');

      const last = await t.journalEntry.findFirst({
        where: { buildingId: input.buildingId },
        orderBy: { seq: 'desc' },
        select: { seq: true, hash: true },
      });
      const seq = (last?.seq ?? 0) + 1;
      const lines = input.lines.map((l) => ({
        fund: l.fund,
        account: l.account,
        unitId: l.unitId ?? null,
        debitRial: rialToString(parseRial(l.debitRial ?? 0n)),
        creditRial: rialToString(parseRial(l.creditRial ?? 0n)),
      }));
      const hash = chainHash(last?.hash, { buildingId: input.buildingId, periodId: input.periodId, seq, kind: input.kind, memo: input.memo, lines, reversesId: input.reversesId ?? null });

      const entry = await t.journalEntry.create({
        data: {
          buildingId: input.buildingId,
          periodId: input.periodId,
          seq,
          kind: input.kind,
          memo: input.memo,
          reversesId: input.reversesId ?? null,
          createdById: input.createdById ?? null,
          prevHash: last?.hash ?? null,
          hash,
          lines: { create: lines.map((l) => ({ ...l, debitRial: l.debitRial, creditRial: l.creditRial })) },
        },
        include: { lines: true },
      });
      await this.audit.record(t, {
        buildingId: input.buildingId,
        actorId: input.createdById ?? null,
        action: `journal.${input.kind.toLowerCase()}`,
        targetType: 'JournalEntry',
        targetId: entry.id,
        payload: { seq, hash },
      });
      return entry;
    };
    return tx ? run(tx) : this.prisma.$transaction(run);
  }

  /** Reversal = the mirror image of an entry, posted into the given OPEN period, with a recorded reason. */
  async reverse(buildingId: string, entryId: string, periodId: string, reason: string, actorId: string) {
    const original = await this.prisma.journalEntry.findFirst({ where: { id: entryId, buildingId }, include: { lines: true, reversedBy: true } });
    if (!original) throw new NotFoundException('سند پیدا نشد');
    if (original.reversedBy) throw new ConflictException('این سند قبلاً معکوس شده است');
    return this.post({
      buildingId: original.buildingId,
      periodId,
      kind: 'REVERSAL',
      memo: `سند معکوس #${original.seq}: ${reason}`,
      reversesId: original.id,
      createdById: actorId,
      lines: original.lines.map((l) => ({ fund: l.fund, account: l.account, unitId: l.unitId, debitRial: l.creditRial.toString(), creditRial: l.debitRial.toString() })),
    });
  }

  /** Balances per fund for the building's bank account (sum of debits − credits on account "bank"). Server-computed, never on the client. */
  async fundBalances(buildingId: string): Promise<Record<Fund, string>> {
    const rows = await this.prisma.journalLine.groupBy({
      by: ['fund'],
      where: { account: 'bank', entry: { buildingId } },
      _sum: { debitRial: true, creditRial: true },
    });
    const out: Record<Fund, string> = { OPERATING: '0', RESERVE: '0', SPECIAL: '0' };
    for (const r of rows) {
      const d = parseRial(r._sum.debitRial?.toString() ?? '0');
      const c = parseRial(r._sum.creditRial?.toString() ?? '0');
      out[r.fund] = rialToString(d - c);
    }
    return out;
  }

  /** Ledger for an audience. Owners never see other units' lines; unit-level rows are aggregated. */
  async ledger(buildingId: string, opts: { periodId?: string; audience: 'owner' | 'staff'; unitId?: string | null; take?: number }) {
    const owner = opts.audience !== 'staff';
    const entries = await this.prisma.journalEntry.findMany({
      where: {
        buildingId,
        ...(opts.periodId ? { periodId: opts.periodId } : {}),
        // owners see a month only after it is closed and published (Orosi Hour), like their statements
        ...(owner ? { period: { publishedAt: { not: null } } } : {}),
      },
      orderBy: { seq: 'desc' },
      take: opts.take ?? 100,
      include: { lines: true, expense: { select: { id: true, title: true, status: true } } },
    });
    return entries.map((e) => ({
      id: e.id,
      seq: e.seq,
      kind: e.kind,
      memo: owner ? ownerMemo(e, opts.unitId ?? null) : e.memo,
      createdAt: e.createdAt,
      hash: e.hash,
      reversesId: e.reversesId,
      expense: e.expense,
      lines:
        opts.audience === 'staff'
          ? e.lines.map((l) => ({ fund: l.fund, account: l.account, unitId: l.unitId, debitRial: l.debitRial.toString(), creditRial: l.creditRial.toString() }))
          : aggregateForOwner(e.lines, opts.unitId ?? null),
    }));
  }
}

const OWNER_MEMO: Partial<Record<EntryKind, string>> = {
  CHARGE: 'شارژ ماهانه‌ی یک واحد',
  PAYMENT: 'پرداخت شارژ یک واحد',
  REVERSAL: 'سند اصلاحی',
  ADJUSTMENT: 'سند اصلاحی',
};

/**
 * Owners never learn which other unit was charged or paid: memos of entries that touch another unit
 * (they carry the unit number and the bank reference) are replaced with a neutral label.
 */
export function ownerMemo(e: { kind: EntryKind; memo: string; lines: { unitId: string | null }[] }, ownUnitId: string | null): string {
  const touchesOtherUnit = e.lines.some((l) => l.unitId && l.unitId !== ownUnitId);
  if (!touchesOtherUnit) return e.memo;
  return OWNER_MEMO[e.kind] ?? 'سند مربوط به یک واحد';
}

function aggregateForOwner(
  lines: { fund: Fund; account: string; unitId: string | null; debitRial: { toString(): string }; creditRial: { toString(): string } }[],
  ownUnitId: string | null,
) {
  const map = new Map<string, { fund: Fund; account: string; unitId: string | null; debit: Rial; credit: Rial }>();
  for (const l of lines) {
    const mine = l.unitId && l.unitId === ownUnitId;
    const key = `${l.fund}|${l.account}|${mine ? l.unitId : 'all'}`;
    const cur = map.get(key) ?? { fund: l.fund, account: l.account, unitId: mine ? l.unitId : null, debit: 0n, credit: 0n };
    cur.debit += parseRial(l.debitRial.toString());
    cur.credit += parseRial(l.creditRial.toString());
    map.set(key, cur);
  }
  return [...map.values()].map((v) => ({ fund: v.fund, account: v.account, unitId: v.unitId, debitRial: v.debit.toString(), creditRial: v.credit.toString() }));
}
