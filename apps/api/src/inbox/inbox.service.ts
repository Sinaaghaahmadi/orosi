import { Injectable, Optional } from '@nestjs/common';
import { SmsService } from '../auth/sms.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Db = Prisma.TransactionClient | PrismaService;
const OFF = 210 * 60_000;

/** Sections of the inbox, by message kind. A kind not listed falls under «ساختمان». */
export const SECTIONS = {
  money: ['payment', 'debt', 'clearance', 'statement', 'expense', 'report'],
  service: ['request', 'job', 'incident'],
  lobby: ['package', 'visit', 'visit-ask', 'visit-answer', 'key'],
  building: ['notice', 'poll', 'booking', 'renovation', 'parking', 'contract', 'member'],
} as const satisfies Record<string, readonly string[]>;
export type Section = keyof typeof SECTIONS;
export const sectionOf = (kind: string): Section => ((Object.keys(SECTIONS) as Section[]).find((k) => (SECTIONS[k] as readonly string[]).includes(kind)) ?? 'building');

/** «ساختمان» also holds every kind no other section claims, so nothing falls out of the filters. */
function kindFilter(section: Section): Prisma.StringFilter<'Notification'> {
  if (section !== 'building') return { in: [...SECTIONS[section]] };
  return { notIn: (['money', 'service', 'lobby'] as const).flatMap((k) => [...SECTIONS[k]]) };
}

export interface Message {
  kind: string;
  title: string;
  body?: string | null;
  link?: string | null;
  urgent?: boolean;
  refType?: string;
  refId?: string;
  /** also text it, unless the unit is in its quiet hours */
  sms?: string;
}

/** Minutes past midnight in Tehran. */
export const tehranMinutes = (t = new Date()) => {
  const d = new Date(t.getTime() + OFF);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
/** Whether `now` falls inside a quiet window that may run past midnight (22:00 → 07:00). */
export function inQuiet(from: string | null | undefined, to: string | null | undefined, now = tehranMinutes()) {
  if (!from || !to) return false;
  const a = mins(from);
  const b = mins(to);
  return a <= b ? now >= a && now < b : now >= a || now < b;
}

/**
 * The in-app inbox: every notice a person gets inside اُرُسی, with an optional SMS that respects the unit's quiet hours.
 * Unit messages go to the people who live there: the tenants when there are any, otherwise the owners and proxies.
 */
@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly sms?: SmsService,
  ) {}

  async toUsers(buildingId: string, userIds: string[], m: Message, db: Db = this.prisma) {
    const ids = [...new Set(userIds)];
    if (!ids.length) return 0;
    await db.notification.createMany({
      data: ids.map((userId) => ({ buildingId, userId, kind: m.kind, title: m.title, body: m.body ?? null, link: m.link ?? null, urgent: !!m.urgent, refType: m.refType ?? null, refId: m.refId ?? null })),
    });
    if (m.sms && this.sms) {
      const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { phone: true } });
      await Promise.all(users.map((u) => this.sms!.notify(u.phone, m.sms!)));
    }
    return ids.length;
  }

  /** Message the people of some units. SMS goes only to units outside their quiet hours (urgent ones always). */
  async toUnits(buildingId: string, unitIds: string[], m: Message, db: Db = this.prisma) {
    if (!unitIds.length) return 0;
    const people = await this.occupants(buildingId, unitIds, db);
    let n = 0;
    const loud = new Set<string>();
    if (m.sms) {
      const notes = await db.deskNote.findMany({ where: { unitId: { in: unitIds } } });
      for (const u of unitIds) {
        const q = notes.find((x) => x.unitId === u);
        if (m.urgent || !q || !inQuiet(q.quietFrom, q.quietTo)) loud.add(u);
      }
    }
    for (const [unitId, userIds] of people) n += await this.toUsers(buildingId, userIds, { ...m, sms: loud.has(unitId) ? m.sms : undefined }, db);
    return n;
  }

  async toRoles(buildingId: string, roles: Prisma.MembershipWhereInput['role'], m: Message, db: Db = this.prisma, exceptUserId?: string) {
    const ms = await db.membership.findMany({ where: { buildingId, role: roles }, select: { userId: true } });
    return this.toUsers(buildingId, ms.map((x) => x.userId).filter((id) => id !== exceptUserId), m, db);
  }

  /** unitId → the user ids who should hear about it */
  async occupants(buildingId: string, unitIds: string[], db: Db = this.prisma) {
    const ms = await db.membership.findMany({ where: { buildingId, unitId: { in: unitIds }, role: { in: ['OWNER', 'TENANT', 'PROXY'] } }, select: { userId: true, unitId: true, role: true } });
    const out = new Map<string, string[]>();
    for (const u of unitIds) {
      const here = ms.filter((x) => x.unitId === u);
      const tenants = here.filter((x) => x.role === 'TENANT');
      out.set(u, (tenants.length ? [...tenants, ...here.filter((x) => x.role === 'PROXY')] : here).map((x) => x.userId));
    }
    return out;
  }

  /**
   * The history: newest first, a page at a time (cursor = the last item's id), filtered by section, unread or urgent.
   * Counts per section come with every page so the filter chips can show them.
   */
  async list(buildingId: string, userId: string, q: { section?: Section; unread?: boolean; urgent?: boolean; before?: string; take?: number } = {}) {
    const take = Math.min(Math.max(q.take ?? 30, 1), 100);
    const where: Prisma.NotificationWhereInput = {
      buildingId, userId,
      ...(q.section ? { kind: kindFilter(q.section) } : {}),
      ...(q.unread ? { readAt: null } : {}),
      ...(q.urgent ? { urgent: true } : {}),
    };
    let cursor: Prisma.NotificationWhereInput = {};
    if (q.before) {
      const c = await this.prisma.notification.findFirst({ where: { id: q.before, userId }, select: { createdAt: true, id: true } });
      if (c) cursor = { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] };
    }
    const [rows, unread, byKind, unreadByKind] = await Promise.all([
      this.prisma.notification.findMany({ where: { AND: [where, cursor] }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: take + 1 }),
      this.prisma.notification.count({ where: { buildingId, userId, readAt: null } }),
      this.prisma.notification.groupBy({ by: ['kind'], where: { buildingId, userId }, _count: true }),
      this.prisma.notification.groupBy({ by: ['kind'], where: { buildingId, userId, readAt: null }, _count: true }),
    ]);
    const sections = Object.fromEntries((Object.keys(SECTIONS) as Section[]).map((k) => [k, {
      total: byKind.filter((x) => sectionOf(x.kind) === k).reduce((a, x) => a + x._count, 0),
      unread: unreadByKind.filter((x) => sectionOf(x.kind) === k).reduce((a, x) => a + x._count, 0),
    }]));
    const items = rows.slice(0, take).map((n) => ({ ...n, section: sectionOf(n.kind) }));
    return { unread, items, sections, next: rows.length > take ? items[items.length - 1].id : null };
  }

  /** One message, in full; opening it reads it. */
  async get(buildingId: string, userId: string, id: string) {
    const n = await this.prisma.notification.findFirst({ where: { id, buildingId, userId } });
    if (!n) return null;
    if (!n.readAt) await this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    return { ...n, section: sectionOf(n.kind), wasUnread: !n.readAt };
  }

  count(buildingId: string, userId: string) {
    return this.prisma.notification.count({ where: { buildingId, userId, readAt: null } }).then((unread) => ({ unread }));
  }

  async read(buildingId: string, userId: string, ids?: string[]) {
    const r = await this.prisma.notification.updateMany({ where: { buildingId, userId, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
    return { read: r.count };
  }
}
