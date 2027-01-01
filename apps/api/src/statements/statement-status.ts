import type { Prisma, StatementStatus } from '../generated/prisma/client.js';
import { parseRial } from '../common/money.js';

type Db = Prisma.TransactionClient;

export interface StatementSlot {
  id: string;
  amountRial: bigint;
  dueDate: Date;
}

/**
 * Status of every statement of one unit, oldest first (D-60: a payment settles the oldest debt first).
 * `paidRial` is everything the unit has paid towards what it was billed (it may exceed the total: credit).
 * A statement that is not fully covered is OVERDUE once its due date has passed, PARTIAL if some of it is
 * covered, otherwise DUE. Pure: the same inputs always give the same statuses.
 */
export function allocateStatuses(statementsOldestFirst: StatementSlot[], paidRial: bigint, now: Date): { id: string; status: StatementStatus }[] {
  return allocateBalances(statementsOldestFirst, paidRial, now).map(({ id, status }) => ({ id, status }));
}

export function allocateBalances(statementsOldestFirst: StatementSlot[], paidRial: bigint, now: Date) {
  let pool = paidRial > 0n ? paidRial : 0n;
  return statementsOldestFirst.map((s) => {
    const covered = pool < s.amountRial ? pool : s.amountRial;
    pool -= covered;
    const status: StatementStatus = covered >= s.amountRial ? 'PAID' : isPastDue(s.dueDate, now) ? 'OVERDUE' : covered > 0n ? 'PARTIAL' : 'DUE';
    return { id: s.id, status, outstandingRial: s.amountRial - covered };
  });
}

/** A statement is due through the whole of its due day; it is overdue from the day after. */
export const DUE_DAY_MS = 24 * 60 * 60 * 1000;
// Date-only deadlines are encoded at UTC midnight. Modern Tehran is UTC+03:30.
const deadlineOffset = DUE_DAY_MS - 210 * 60_000;
export const isPastDue = (dueDate: Date, now: Date) => dueDate.getTime() + deadlineOffset <= now.getTime();

const sumOf = (v: { toString(): string } | null | undefined) => parseRial(v?.toString() ?? '0');

/**
 * Recompute the status of every statement of the given units from the journal. Run it after anything that changes
 * what a unit owes or has paid: a payment, a reversal, a month close (new statements). Call it inside the same
 * transaction (under the building ledger lock) as the write that made it necessary, so two writers cannot leave a
 * stale status behind. Three queries for any number of units, plus one UPDATE per status that actually changes.
 *
 * billed  = Σ statement amounts + CHARGE debits of periods that are not closed yet (no statement so far)
 * owed    = Σ receivable debits − Σ receivable credits for the unit (every entry: charges, payments, reversals)
 * paid    = billed − owed, spread over the statements oldest first.
 */
export async function refreshUnitStatements(db: Db, unitIds: string | string[], now = new Date()): Promise<void> {
  const allocations = await unitAllocations(db, unitIds, now);
  for (const n of allocations) {
    if (n.previousStatus === n.status) continue;
    // status is the one mutable column on a statement (see the statement_guard trigger)
    await db.$executeRaw`UPDATE "Statement" SET "status" = ${n.status}::"StatementStatus" WHERE "id" = ${n.id}`;
  }
}

/** Call within the ledger write transaction or a consistent read snapshot. */
export async function statementAllocation(db: Db, unitId: string, statementId: string, now = new Date()) {
  const row = (await unitAllocations(db, unitId, now)).find((s) => s.id === statementId);
  if (!row) return undefined;
  return { id: row.id, status: row.status, outstandingRial: row.outstandingRial };
}

async function unitAllocations(db: Db, unitIds: string | string[], now: Date) {
  const allocations: { id: string; status: StatementStatus; previousStatus: StatementStatus; outstandingRial: bigint }[] = [];
  const ids = [...new Set(Array.isArray(unitIds) ? unitIds : [unitIds])];
  if (ids.length === 0) return allocations;
  const statements = await db.statement.findMany({ where: { unitId: { in: ids } }, select: { id: true, status: true, unitId: true, amountRial: true, dueDate: true, period: { select: { year: true, month: true } } } });
  if (statements.length === 0) return allocations;

  const unbilled = await db.journalLine.groupBy({
    by: ['unitId'],
    where: { unitId: { in: ids }, account: 'receivable', entry: { kind: 'CHARGE', reversedBy: null, period: { status: { not: 'CLOSED' } } } },
    _sum: { debitRial: true },
  });
  const ledger = await db.journalLine.groupBy({ by: ['unitId'], where: { unitId: { in: ids }, account: 'receivable' }, _sum: { debitRial: true, creditRial: true } });

  for (const unitId of ids) {
    const own = statements.filter((s) => s.unitId === unitId).sort((a, b) => a.period.year - b.period.year || a.period.month - b.period.month);
    if (own.length === 0) continue;
    const u = unbilled.find((r) => r.unitId === unitId);
    const l = ledger.find((r) => r.unitId === unitId);
    const billed = own.reduce((acc, s) => acc + sumOf(s.amountRial), 0n) + sumOf(u?._sum.debitRial);
    const owed = sumOf(l?._sum.debitRial) - sumOf(l?._sum.creditRial);
    const next = allocateBalances(
      own.map((s) => ({ id: s.id, amountRial: sumOf(s.amountRial), dueDate: s.dueDate })),
      billed - owed,
      now,
    );
    next.forEach((n, index) => allocations.push({ ...n, previousStatus: own[index].status }));
  }
  return allocations;
}

/** Units touched by journal lines (receivable side) — the units whose statements a posting can change. */
export function unitsOf(lines: { unitId: string | null }[]): string[] {
  return [...new Set(lines.map((l) => l.unitId).filter((u): u is string => !!u))];
}

/**
 * Time-based half of the status: a statement still DUE or PARTIAL after its due date becomes OVERDUE.
 * Nothing else changes with time, so this one UPDATE keeps every status correct without a scheduler.
 * It runs before statements are read (owner list, statement page, units list, collection rate), which works the
 * same on the Docker stack and on serverless hosting, where a background timer would not run.
 */
export async function sweepOverdue(db: Db, scope: { buildingId?: string; unitIds?: string[]; statementId?: string }, now = new Date()): Promise<number> {
  if (scope.unitIds && scope.unitIds.length === 0) return 0;
  const r = await db.statement.updateMany({
    where: {
      status: { in: ['DUE', 'PARTIAL'] },
      dueDate: { lte: new Date(now.getTime() - deadlineOffset) },
      ...(scope.buildingId ? { buildingId: scope.buildingId } : {}),
      ...(scope.unitIds ? { unitId: { in: scope.unitIds } } : {}),
      ...(scope.statementId ? { id: scope.statementId } : {}),
    },
    data: { status: 'OVERDUE' },
  });
  return r.count;
}
