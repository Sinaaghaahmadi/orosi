import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../common/audit.service.js';
import { chainHash, sha256 } from '../common/hash.js';
import { faDigits } from '../common/jalali.js';
import { lockBuildingLedger } from '../common/locks.js';
import { parseRial, rialToString, type Rial } from '../common/money.js';
import type { EntryKind, Fund, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { refreshUnitStatements, unitsOf } from '../statements/statement-status.js';

export interface LineInput {
  fund: Fund;
  account: string;
  unitId?: string | null;
  debitRial?: Rial | string;
  creditRial?: Rial | string;
}

export interface PostEntryInput {
  allocation?: import('./allocation.js').AllocationRow;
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
        payload: { seq, hash, ...(input.allocation ? { allocation: input.allocation } : {}) },
      });
      return entry;
    };
    return tx ? run(tx) : this.prisma.$transaction(run);
  }

  /**
   * Reversal = the mirror image of an entry, posted into the given OPEN period, with a recorded reason.
   * Reversing a payment or a charge changes what a unit owes, so the unit's statement statuses are recomputed
   * in the same transaction.
   */
  async reverse(buildingId: string, entryId: string, periodId: string, reason: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockBuildingLedger(tx, buildingId);
      const original = await tx.journalEntry.findFirst({ where: { id: entryId, buildingId }, include: { lines: true, reversedBy: true } });
      if (!original) throw new NotFoundException('سند پیدا نشد');
      if (original.reversedBy) throw new ConflictException('این سند قبلاً معکوس شده است');
      const entry = await this.post(
        {
          buildingId: original.buildingId,
          periodId,
          kind: 'REVERSAL',
          memo: `سند معکوس #${original.seq}: ${reason}`,
          reversesId: original.id,
          createdById: actorId,
          lines: original.lines.map((l) => ({ fund: l.fund, account: l.account, unitId: l.unitId, debitRial: l.creditRial.toString(), creditRial: l.debitRial.toString() })),
        },
        tx,
      );
      await refreshUnitStatements(tx, unitsOf(original.lines));
      return entry;
    });
  }

  /** Balances per fund for the building's bank account (sum of debits − credits on account "bank"). Server-computed, never on the client. */
  async fundBalances(buildingId: string, db: Prisma.TransactionClient = this.prisma): Promise<Record<Fund, string>> {
    const rows = await db.journalLine.groupBy({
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

  /**
   * Ledger for an audience. Owners never see other units' lines; unit-level rows are aggregated, and the entries
   * of other units are merged per period and kind (see groupOtherUnits) so that no single row can be matched to
   * a unit by its position or amount. `unitIds` are the caller's own units (an owner may hold several).
   */
  async ledger(buildingId: string, opts: { periodId?: string; audience: 'owner' | 'staff'; unitIds?: string[]; take?: number }) {
    const owner = opts.audience !== 'staff';
    const own = opts.unitIds ?? [];
    const entries = await this.prisma.journalEntry.findMany({
      where: {
        buildingId,
        ...(opts.periodId ? { periodId: opts.periodId } : {}),
        // owners see a month only after it is closed and published (Orosi Hour), like their statements
        ...(owner ? { period: { publishedAt: { not: null } } } : {}),
      },
      orderBy: { seq: 'desc' },
      take: opts.take ?? 100,
      include: { lines: true, expense: { select: { id: true, title: true, status: true } }, reversedBy: { select: { id: true } } },
    });
    if (!owner) {
      return entries.map((e) => ({
        id: e.id,
        seq: e.seq,
        kind: e.kind,
        memo: e.memo,
        createdAt: e.createdAt,
        hash: e.hash,
        reversesId: e.reversesId,
        reversedById: e.reversedBy?.id ?? null,
        expense: e.expense,
        lines: e.lines.map((l) => ({ fund: l.fund, account: l.account, unitId: l.unitId, debitRial: l.debitRial.toString(), creditRial: l.creditRial.toString() })),
      }));
    }
    return groupOtherUnits(entries, own);
  }
}

const OWNER_MEMO: Partial<Record<EntryKind, string>> = {
  CHARGE: 'شارژ ماهانه‌ی یک واحد',
  PAYMENT: 'پرداخت شارژ یک واحد',
  REVERSAL: 'سند اصلاحی',
  ADJUSTMENT: 'سند اصلاحی',
};

const ownList = (own: string | string[] | null) => (own === null ? [] : Array.isArray(own) ? own : [own]);
const touchesOtherUnit = (lines: { unitId: string | null }[], own: string[]) => lines.some((l) => l.unitId && !own.includes(l.unitId));

/**
 * Owners never learn which other unit was charged or paid: memos of entries that touch another unit
 * (they carry the unit number and the bank reference) are replaced with a neutral label.
 */
export function ownerMemo(e: { kind: EntryKind; memo: string; lines: { unitId: string | null }[] }, ownUnitIds: string | string[] | null): string {
  if (!touchesOtherUnit(e.lines, ownList(ownUnitIds))) return e.memo;
  return OWNER_MEMO[e.kind] ?? 'سند مربوط به یک واحد';
}

const GROUP_MEMO: Partial<Record<EntryKind, (n: number) => string>> = {
  CHARGE: (n) => `شارژ ماهانه‌ی ${faDigits(n)} واحد`,
  PAYMENT: (n) => `پرداخت شارژ واحدها (${faDigits(n)} پرداخت)`,
};

type OwnerEntry = {
  id: string; seq: number; kind: EntryKind; memo: string; periodId: string; createdAt: Date; hash: string; reversesId: string | null;
  expense: { id: string; title: string; status: string } | null;
  lines: { fund: Fund; account: string; unitId: string | null; debitRial: { toString(): string }; creditRial: { toString(): string } }[];
};

/**
 * The owner's ledger. The owner's own entries and building-wide entries (expenses) are shown one by one. Entries
 * that touch other units are merged into one row per period and kind ("monthly charge of 63 units", "unit
 * payments (41 payments)"), with summed lines. Shown one by one, charges come in unit-number order and each
 * amount follows the unit's area, so matching payment amounts against charge amounts told who paid when.
 * A merged row carries the hash of its member hashes and the highest seq among them.
 */
export function groupOtherUnits(entries: OwnerEntry[], own: string[]) {
  const groups = new Map<string, OwnerEntry[]>();
  const order: (OwnerEntry | string)[] = [];
  for (const e of entries) {
    if (!touchesOtherUnit(e.lines, own)) {
      order.push(e);
      continue;
    }
    const key = `${e.periodId}|${e.kind}`;
    if (!groups.has(key)) {
      groups.set(key, []);
      order.push(key);
    }
    groups.get(key)!.push(e);
  }
  return order.map((item) => {
    if (typeof item !== 'string') {
      return { id: item.id, seq: item.seq, kind: item.kind, memo: ownerMemo(item, own), createdAt: item.createdAt, hash: item.hash, reversesId: item.reversesId, expense: item.expense, lines: aggregateForOwner(item.lines, own) };
    }
    const members = groups.get(item)!;
    const first = members[0]; // entries arrive newest first
    const memo = members.length === 1 ? ownerMemo(first, own) : (GROUP_MEMO[first.kind]?.(members.length) ?? `${OWNER_MEMO[first.kind] ?? 'سند مربوط به واحدها'} (${faDigits(members.length)} سند)`);
    return {
      id: `group:${item}`,
      seq: first.seq,
      kind: first.kind,
      memo,
      createdAt: first.createdAt,
      hash: members.length === 1 ? first.hash : sha256(members.map((m) => m.hash).join('|')),
      reversesId: null,
      expense: null,
      count: members.length,
      lines: aggregateForOwner(members.flatMap((m) => m.lines), own),
    };
  });
}

function aggregateForOwner(
  lines: { fund: Fund; account: string; unitId: string | null; debitRial: { toString(): string }; creditRial: { toString(): string } }[],
  own: string[],
) {
  const map = new Map<string, { fund: Fund; account: string; unitId: string | null; debit: Rial; credit: Rial }>();
  for (const l of lines) {
    const mine = !!l.unitId && own.includes(l.unitId);
    const key = `${l.fund}|${l.account}|${mine ? l.unitId : 'all'}`;
    const cur = map.get(key) ?? { fund: l.fund, account: l.account, unitId: mine ? l.unitId : null, debit: 0n, credit: 0n };
    cur.debit += parseRial(l.debitRial.toString());
    cur.credit += parseRial(l.creditRial.toString());
    map.set(key, cur);
  }
  return [...map.values()].map((v) => ({ fund: v.fund, account: v.account, unitId: v.unitId, debitRial: v.debit.toString(), creditRial: v.credit.toString() }));
}
