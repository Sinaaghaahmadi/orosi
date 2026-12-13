/** The manager's lights against PostgreSQL (skipped without DATABASE_URL): presence from members, use and invites. */
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BuildingsService } from '../buildings/buildings.service.js';
import { AuditService } from '../common/audit.service.js';
import { JournalService } from '../journal/journal.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const digits = () => String(Math.floor(Math.random() * 1e7)).padStart(7, '0');

describe.skipIf(!run)('manager lights against PostgreSQL', () => {
  let prisma: PrismaService;
  let buildings: BuildingsService;
  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    buildings = new BuildingsService(prisma, new JournalService(prisma, audit), audit);
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('lights each unit by who is there, top floor first', async () => {
    const t = randomBytes(4).toString('hex');
    const b = await prisma.building.create({ data: { slug: `lt-${t}`, name: `برج ${t}` } });
    const [a, c, d, e] = await Promise.all([['101', 1], ['102', 1], ['201', 2], ['202', 2]].map(([number, floor]) => prisma.unit.create({ data: { buildingId: b.id, number: String(number), floor: Number(floor), areaM2: '100' } })));
    const active = await prisma.user.create({ data: { phone: `+98912${digits()}`, lastSeenAt: new Date() } });
    const idle = await prisma.user.create({ data: { phone: `+98912${digits()}`, lastSeenAt: new Date(Date.now() - 30 * 86_400_000) } });
    await prisma.membership.create({ data: { userId: active.id, buildingId: b.id, unitId: a.id, role: 'TENANT' } });
    await prisma.membership.create({ data: { userId: idle.id, buildingId: b.id, unitId: c.id, role: 'OWNER' } });
    await prisma.invite.create({ data: { buildingId: b.id, unitId: d.id, phone: `+98912${digits()}`, role: 'OWNER', code: randomBytes(6).toString('base64url'), expiresAt: new Date(Date.now() + 86_400_000) } });
    const l = await buildings.lights(b.id);
    expect(l.units.map((u) => [u.number, u.presence, u.pay])).toEqual([['201', 'invited', 'none'], ['202', 'none', 'none'], ['101', 'active', 'none'], ['102', 'joined', 'none']]);
    expect(l.units.find((u) => u.id === a.id)?.occupancy).toBe('tenant');
    expect(l.presence).toEqual({ invited: 1, none: 1, active: 1, joined: 1 });
    expect(e.id).toBeTruthy();
  });
});
