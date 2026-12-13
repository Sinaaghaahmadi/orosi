import { Injectable, Optional } from '@nestjs/common';
import { SmsService } from '../auth/sms.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Db = Prisma.TransactionClient | PrismaService;
const OFF = 210 * 60_000;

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

  async list(buildingId: string, userId: string) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { buildingId, userId }, orderBy: { createdAt: 'desc' }, take: 60 }),
      this.prisma.notification.count({ where: { buildingId, userId, readAt: null } }),
    ]);
    return { unread, items };
  }

  count(buildingId: string, userId: string) {
    return this.prisma.notification.count({ where: { buildingId, userId, readAt: null } }).then((unread) => ({ unread }));
  }

  async read(buildingId: string, userId: string, ids?: string[]) {
    const r = await this.prisma.notification.updateMany({ where: { buildingId, userId, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
    return { read: r.count };
  }
}
