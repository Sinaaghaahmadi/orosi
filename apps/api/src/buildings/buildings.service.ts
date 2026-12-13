import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { canInvite, UNIT_ROLES } from '../auth/invite-policy.js';
import { AuditService } from '../common/audit.service.js';
import { normalizePhone } from '../common/phone.js';
import type { Role } from '../generated/prisma/enums.js';
import { JournalService } from '../journal/journal.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DUE_DAY_MS, sweepOverdue } from '../statements/statement-status.js';

@Injectable()
export class BuildingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly journal: JournalService,
    private readonly audit: AuditService,
  ) {}

  async mine(userId: string) {
    const ms = await this.prisma.membership.findMany({
      where: { userId },
      include: { building: true, unit: true },
      orderBy: { createdAt: 'asc' },
    });
    const byBuilding = new Map<string, { id: string; slug: string; name: string; roles: Role[]; units: { id: string; number: string }[] }>();
    for (const m of ms) {
      const b = byBuilding.get(m.buildingId) ?? { id: m.building.id, slug: m.building.slug, name: m.building.name, roles: [], units: [] };
      if (!b.roles.includes(m.role)) b.roles.push(m.role);
      if (m.unit && !b.units.find((u) => u.id === m.unit!.id)) b.units.push({ id: m.unit.id, number: m.unit.number });
      byBuilding.set(m.buildingId, b);
    }
    return [...byBuilding.values()];
  }

  async summary(buildingId: string, userId: string) {
    const member = await this.prisma.membership.findFirst({ where: { userId, buildingId } });
    if (!member) throw new NotFoundException('ساختمان پیدا نشد');
    const b = await this.prisma.building.findUnique({ where: { id: buildingId }, include: { _count: { select: { units: true } } } });
    if (!b) throw new NotFoundException();
    const funds = await this.journal.fundBalances(buildingId);
    const latest = await this.prisma.fiscalPeriod.findFirst({ where: { buildingId, status: 'CLOSED' }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
    const open = await this.prisma.fiscalPeriod.findFirst({ where: { buildingId, status: 'OPEN' }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
    // collection rate, as a percentage only (F10). It is measured on the latest closed month whose statements have
    // fallen due: right after a close the new month's statements are not due yet, and measuring them would show a
    // rate near zero every month. Before any month has fallen due, the latest closed month is used.
    await sweepOverdue(this.prisma, { buildingId });
    let collectionPct: number | null = null;
    let collectionPeriod: { year: number; month: number } | null = null;
    if (latest) {
      const dueCutoff = new Date(Date.now() - DUE_DAY_MS);
      const fallenDue = await this.prisma.statement.findFirst({
        where: { buildingId, dueDate: { lte: dueCutoff } },
        orderBy: [{ period: { year: 'desc' } }, { period: { month: 'desc' } }],
        select: { period: { select: { id: true, year: true, month: true } } },
      });
      const p = fallenDue?.period ?? latest;
      const sts = await this.prisma.statement.findMany({ where: { periodId: p.id }, select: { status: true } });
      if (sts.length) {
        collectionPct = Math.round((sts.filter((s) => s.status === 'PAID').length / sts.length) * 100);
        collectionPeriod = { year: p.year, month: p.month };
      }
    }
    return {
      id: b.id,
      slug: b.slug,
      name: b.name,
      nameEn: b.nameEn,
      bankName: b.bankName,
      ibanMasked: b.ibanMasked,
      orosiHourDay: b.orosiHourDay,
      unitCount: b._count.units,
      funds,
      latestClosed: latest ? { id: latest.id, year: latest.year, month: latest.month, closedAt: latest.closedAt, hash: latest.hash, publishedAt: latest.publishedAt } : null,
      openPeriod: open ? { id: open.id, year: open.year, month: open.month } : null,
      collectionPct,
      collectionPeriod,
    };
  }

  async units(buildingId: string) {
    await sweepOverdue(this.prisma, { buildingId });
    const units = await this.prisma.unit.findMany({
      where: { buildingId },
      orderBy: [{ floor: 'asc' }, { number: 'asc' }],
      include: {
        memberships: { include: { user: { select: { displayName: true } } } },
        statements: { orderBy: { issuedAt: 'desc' }, take: 1 },
        // any overdue statement, not only the latest: a unit that still owes last month is overdue even after a new month is issued
        _count: { select: { statements: { where: { status: 'OVERDUE' } } } },
      },
    });
    // the oldest overdue statement of each unit, so the list can say since when and how much is overdue
    const overdue = await this.prisma.statement.findMany({ where: { buildingId, status: 'OVERDUE' }, orderBy: { dueDate: 'asc' }, select: { unitId: true, amountRial: true, dueDate: true } });
    const oldestOverdue = new Map<string, { amountRial: string; dueDate: Date }>();
    for (const o of overdue) if (!oldestOverdue.has(o.unitId)) oldestOverdue.set(o.unitId, { amountRial: o.amountRial.toString(), dueDate: o.dueDate });
    return units.map((u) => ({
      id: u.id,
      number: u.number,
      floor: u.floor,
      areaM2: u.areaM2.toString(),
      occupancy: u.memberships.some((m) => m.role === 'TENANT') ? 'tenant' : u.memberships.some((m) => m.role === 'PROXY') ? 'proxy' : 'owner',
      latestStatement: u.statements[0] ? { id: u.statements[0].id, status: u.statements[0].status, amountRial: u.statements[0].amountRial.toString(), dueDate: u.statements[0].dueDate } : null,
      overdueCount: u._count.statements,
      oldestOverdue: oldestOverdue.get(u.id) ?? null,
      // the unit's standing for the list and its filter: OVERDUE if any statement is overdue, else the latest statement's status
      standing: u._count.statements > 0 ? 'OVERDUE' : (u.statements[0]?.status ?? null),
    }));
  }

  async create(input: { slug: string; name: string; nameEn?: string; bankName?: string; ibanMasked?: string }, actorId: string) {
    const exists = await this.prisma.building.findUnique({ where: { slug: input.slug } });
    if (exists) throw new ConflictException('slug تکراری است');
    return this.prisma.$transaction(async (tx) => {
      const b = await tx.building.create({ data: input });
      // the admin who creates a building administers it: without this membership every building-scoped route
      // (open it, add units, invite the manager) answered 403 and the new building could not be set up
      await tx.membership.create({ data: { userId: actorId, buildingId: b.id, role: 'ADMIN' } });
      await this.audit.record(tx, { buildingId: b.id, actorId, action: 'building.create', targetType: 'Building', targetId: b.id });
      return b;
    });
  }

  async addUnits(buildingId: string, units: { number: string; floor: number; areaM2: string }[], actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.unit.createManyAndReturn({ data: units.map((u) => ({ ...u, buildingId })), skipDuplicates: true });
      await this.audit.record(tx, { buildingId, actorId, action: 'units.import', targetType: 'Building', targetId: buildingId, payload: { count: created.length } });
      return created.map((u) => ({ ...u, areaM2: u.areaM2.toString() }));
    });
  }

  async invite(buildingId: string, input: { phone: string; role: Role; unitId?: string }, actorId: string, inviterRoles: readonly Role[]) {
    if (!canInvite(inviterRoles, input.role)) throw new ForbiddenException('نقش شما اجازه‌ی دعوت با این نقش را ندارد');
    if (input.unitId) {
      const unit = await this.prisma.unit.findFirst({ where: { id: input.unitId, buildingId } });
      if (!unit) throw new NotFoundException('واحد در این ساختمان پیدا نشد');
    } else if (UNIT_ROLES.includes(input.role)) {
      throw new BadRequestException('برای مالک، مستأجر یا نماینده باید واحد مشخص شود');
    }
    const code = randomBytes(6).toString('base64url');
    const inv = await this.prisma.invite.create({
      data: { buildingId, phone: normalizePhone(input.phone), role: input.role, unitId: input.unitId ?? null, code, invitedById: actorId, expiresAt: new Date(Date.now() + 14 * 24 * 3600 * 1000) },
    });
    await this.audit.record(this.prisma, { buildingId, actorId, action: 'invite.create', targetType: 'Invite', targetId: inv.id, payload: { role: input.role } });
    return { id: inv.id, code: inv.code, expiresAt: inv.expiresAt };
  }
}
