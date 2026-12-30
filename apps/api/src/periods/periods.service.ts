import { assertBalanced } from '../journal/journal.service.js';
import { ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InboxService } from '../inbox/inbox.service.js';
import { AuditService } from '../common/audit.service.js';
import { chainHash, sha256 } from '../common/hash.js';
import { lockBuildingLedger } from '../common/locks.js';
import { faDigits, JALALI_MONTHS_FA, periodLabel, statementDueDate, toJalali } from '../common/jalali.js';
import { parseRial, rialToString, tomanFa } from '../common/money.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { refreshUnitStatements } from '../statements/statement-status.js';

export type PaneState = 'none' | 'future' | 'open' | 'closing' | 'closed' | 'latest';

@Injectable()
export class PeriodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly inbox?: InboxService,
  ) {}

  /** The YearLattice: 12 Jalali months with their pane state. Months before the building's first entry are "none" (I-09). */
  async yearLattice(buildingId: string, year?: number) {
    const now = toJalali(new Date());
    const jy = year ?? now.jy;
    const periods = await this.prisma.fiscalPeriod.findMany({ where: { buildingId, year: jy } });
    const first = await this.prisma.fiscalPeriod.findFirst({ where: { buildingId }, orderBy: [{ year: 'asc' }, { month: 'asc' }] });
    const latestClosed = await this.prisma.fiscalPeriod.findFirst({ where: { buildingId, status: 'CLOSED' }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
    const months = Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      const p = periods.find((x) => x.month === m);
      let state: PaneState;
      if (p) {
        state = p.status === 'CLOSED' ? (latestClosed && latestClosed.id === p.id ? 'latest' : 'closed') : p.status === 'CLOSING' ? 'closing' : 'open';
      } else if (first && (jy < first.year || (jy === first.year && m < first.month))) {
        state = 'none';
      } else if (jy > now.jy || (jy === now.jy && m > now.jm)) {
        state = 'future';
      } else {
        state = 'none';
      }
      return { year: jy, month: m, label: periodLabel(jy, m, 'fa'), labelEn: periodLabel(jy, m, 'en'), state, periodId: p?.id ?? null, closedAt: p?.closedAt ?? null, hash: p?.hash ?? null };
    });
    return { year: jy, months };
  }

  async get(buildingId: string, year: number, month: number) {
    const p = await this.prisma.fiscalPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year, month } }, include: { closedBy: { select: { displayName: true } } } });
    if (!p) throw new NotFoundException('دوره پیدا نشد');
    return p;
  }

  /**
   * Accountant closes a month: the ledger of the period is hashed, the period is locked (DB trigger forbids
   * later entries), and one immutable statement per unit is issued from the period's CHARGE entries.
   * Publication (Orosi Hour) is a separate timestamp.
   */
  async close(buildingId: string, year: number, month: number, actorId: string, dueDayOverride?: number) {
    return this.prisma.$transaction(async (tx) => {
      // no entry may be posted between reading the period's entries and locking the period
      await lockBuildingLedger(tx, buildingId);
      const p = await tx.fiscalPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year, month } } });
      if (!p) throw new NotFoundException('دوره پیدا نشد');
      if (p.status === 'CLOSED') throw new ConflictException('این دوره قبلاً بسته شده است');
      // forward-only: an earlier open period must close first
      const earlierOpen = await tx.fiscalPeriod.findFirst({ where: { buildingId, status: { not: 'CLOSED' }, OR: [{ year: { lt: year } }, { year, month: { lt: month } }] } });
      if (earlierOpen) throw new ConflictException(`ابتدا ${periodLabel(earlierOpen.year, earlierOpen.month)} باید بسته شود`);

      const entries = await tx.journalEntry.findMany({ where: { periodId: p.id }, orderBy: { seq: 'asc' }, include: { lines: true, reversedBy: { select: { id: true } } } });
      // Recheck stored entries after acquiring the period lock, before issuing statements.
      for (const entry of entries) assertBalanced(entry.lines.map(l=>({
        fund:l.fund,account:l.account,unitId:l.unitId,debitRial:l.debitRial.toString(),creditRial:l.creditRial.toString()
      })));
      const hash = sha256(entries.map((e) => e.hash).join('|'));

      // statements: per unit, sum of receivable debits in CHARGE entries of this period
      const units = await tx.unit.findMany({ where: { buildingId } });
      const nextMonth = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
      // the due day announced with the month's charge, unless the accountant sets one now; 15 by default
      const dueDate = statementDueDate(year, month, dueDayOverride ?? p.dueDay ?? 15);
      const issuedUnits: string[] = [];
      const issuedStatements: { unitId: string; id: string; total: bigint }[] = [];
      // Keep reversals in the hash, but never invoice a cancelled charge.
      const rules = new Map<string, import('../journal/allocation.js').AllocationRow>();
      const audits = await tx.auditEvent.findMany({
        where:{buildingId,action:'journal.charge',targetId:{in:entries.filter(e=>e.kind==='CHARGE'&&!e.reversedBy).map(e=>e.id)}},
        select:{payload:true},
      });
      for(const a of audits){
        const row=(a.payload as {allocation?:import('../journal/allocation.js').AllocationRow}|null)?.allocation;
        if(row) rules.set(row.unitId,row);
      }
      const byUnit = new Map<string, (typeof entries)[number]['lines']>();
      for (const entry of entries) {
        if (entry.kind !== 'CHARGE' || entry.reversedBy) continue;
        for (const line of entry.lines) {
          if (!line.unitId || line.account !== 'receivable') continue;
          const lines = byUnit.get(line.unitId) ?? [];
          lines.push(line);
          byUnit.set(line.unitId, lines);
        }
      }
      for (const u of units) {
        const charge = byUnit.get(u.id) ?? [];
        if (charge.length === 0) continue;
        const byFund = new Map<string, bigint>();
        for (const l of charge) byFund.set(l.fund, (byFund.get(l.fund) ?? 0n) + parseRial(l.debitRial.toString()));
        const total = [...byFund.values()].reduce((a, b) => a + b, 0n);
        const rule = rules.get(u.id);
        const lines = [...byFund.entries()].map(([fund, amt]) => ({
          label: fund === 'OPERATING' ? 'سهم هزینه‌های جاری' : fund === 'RESERVE' ? 'سهم صندوق ذخیره' : 'شارژ ویژه',
          basis: fund === 'OPERATING' ? (rule?.basis ?? `بر اساس متراژ ${u.areaM2.toString()} م²`) : 'طبق مصوبه‌ی مجمع',
          ...(rule && (fund==='OPERATING'||fund==='RESERVE') && String(amt)===(fund==='OPERATING'?rule.operating:rule.reserve)
            ? {split:fund==='OPERATING'?rule.operatingSplit:rule.reserveSplit}:{}),
          amountRial: rialToString(amt),
          fund,
        }));
        const stHash = chainHash(hash, { periodId: p.id, unitId: u.id, total: total.toString(), lines });
        const st = await tx.statement.create({ data: { buildingId, periodId: p.id, unitId: u.id, amountRial: total.toString(), dueDate, lines, hash: stHash } });
        issuedUnits.push(u.id);
        issuedStatements.push({ unitId: u.id, id: st.id, total });
      }

      const issued = issuedUnits.length;
      const closed = await tx.fiscalPeriod.update({ where: { id: p.id }, data: { status: 'CLOSED', closedAt: new Date(), closedById: actorId, hash } });
      // a statement starts life with the status the unit has earned: a unit that already paid this month's charge
      // (or has credit) gets PAID, not DUE. Runs after the period is CLOSED so its charge counts as billed once.
      await refreshUnitStatements(tx, issuedUnits);
      // each unit hears of its own statement, with a link straight to it
      if (this.inbox) {
        const label = periodLabel(year, month);
        const paid = new Set((await tx.statement.findMany({ where: { id: { in: issuedStatements.map((x) => x.id) }, status: 'PAID' }, select: { id: true } })).map((x) => x.id));
        for (const st of issuedStatements)
          await this.inbox.toUnits(buildingId, [st.unitId], {
            kind: 'statement', refType: 'statement', refId: st.id, link: `/statements/${st.id}`,
            title: paid.has(st.id) ? `صورت‌حساب ${label} صادر شد؛ پرداخت‌شده است` : `صورت‌حساب ${label} صادر شد`,
            body: `${tomanFa(st.total)} تومان${paid.has(st.id) ? '' : ` · مهلت ${faDigits(toJalali(dueDate).jd)} ${JALALI_MONTHS_FA[toJalali(dueDate).jm - 1]}`}`,
          }, tx);
      }
      await this.audit.record(tx, { buildingId, actorId, action: 'period.close', targetType: 'FiscalPeriod', targetId: p.id, payload: { hash, entries: entries.length, statements: issued } });
      // make sure the next month exists so new entries have somewhere to go
      await tx.fiscalPeriod.upsert({ where: { buildingId_year_month: { buildingId, year: nextMonth.y, month: nextMonth.m } }, update: {}, create: { buildingId, year: nextMonth.y, month: nextMonth.m } });
      return { ...closed, statementsIssued: issued };
    }, {timeout:120000});
  }

  /** Orosi Hour: mark the closed period as published (owners see the report from this moment). */
  async publish(buildingId: string, year: number, month: number, actorId: string) {
    const p = await this.get(buildingId, year, month);
    if (p.status !== 'CLOSED') throw new ConflictException('فقط دوره‌ی بسته‌شده منتشر می‌شود');
    if (p.publishedAt) return p;
    const updated = await this.prisma.fiscalPeriod.update({ where: { id: p.id }, data: { publishedAt: new Date() } });
    await this.inbox?.toRoles(buildingId, { in: ['OWNER', 'TENANT', 'PROXY', 'BOARD', 'MANAGER', 'ACCOUNTANT'] }, { kind: 'report', refType: 'period', refId: p.id, link: '/building', title: `گزارش ماهانهٔ ${periodLabel(year, month)} منتشر شد`, body: 'ورودی‌ها، هزینه‌ها و موجودی صندوق‌ها با سند.' }, undefined, actorId);
    await this.audit.record(this.prisma, { buildingId, actorId, action: 'period.publish', targetType: 'FiscalPeriod', targetId: p.id });
    return updated;
  }

  /** Monthly report figures per fund: opening, in, out, closing. Server-computed from the journal. */
  async report(buildingId: string, year: number, month: number, audience: 'owner' | 'staff' = 'staff') {
    const p = await this.get(buildingId, year, month);
    if (audience === 'owner' && !p.publishedAt) throw new ForbiddenException('گزارش این ماه هنوز منتشر نشده است');
    const before = await this.prisma.journalLine.groupBy({
      by: ['fund'],
      where: { account: 'bank', entry: { buildingId, period: { OR: [{ year: { lt: year } }, { year, month: { lt: month } }] } } },
      _sum: { debitRial: true, creditRial: true },
    });
    const during = await this.prisma.journalLine.groupBy({ by: ['fund'], where: { account: 'bank', entry: { periodId: p.id } }, _sum: { debitRial: true, creditRial: true } });
    const funds = (['OPERATING', 'RESERVE', 'SPECIAL'] as const).map((fund) => {
      const b = before.find((r) => r.fund === fund);
      const d = during.find((r) => r.fund === fund);
      const opening = parseRial(b?._sum.debitRial?.toString() ?? '0') - parseRial(b?._sum.creditRial?.toString() ?? '0');
      const inflow = parseRial(d?._sum.debitRial?.toString() ?? '0');
      const outflow = parseRial(d?._sum.creditRial?.toString() ?? '0');
      return { fund, openingRial: opening.toString(), inRial: inflow.toString(), outRial: outflow.toString(), closingRial: (opening + inflow - outflow).toString() };
    });
    return { period: { id: p.id, year, month, label: periodLabel(year, month), status: p.status, closedAt: p.closedAt, publishedAt: p.publishedAt, hash: p.hash }, funds };
  }
}
