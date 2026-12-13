/**
 * «قراردادها» against PostgreSQL (skipped without DATABASE_URL): who may write and see what, the reminders
 * before and after the end day (each sent once), renewal and early end. Each test builds its own building.
 */
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import { ContractsService } from '../contracts/contracts.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const DAY = 24 * 3600_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const PDF = Buffer.from('%PDF-1.4\n%test\n').toString('base64');

describe.skipIf(!run)('contracts against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let contracts: ContractsService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    inbox = new InboxService(prisma, sms);
    contracts = new ContractsService(prisma, new AuditService(prisma), inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `ct-${t}`, name: `برج آزمون ${t}` } });
    const u1 = await prisma.unit.create({ data: { buildingId: b.id, number: '101', floor: 1, areaM2: '100' } });
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    return { b, manager: await person('MANAGER'), board: await person('BOARD'), accountant: await person('ACCOUNTANT'), tech: await person('TECHNICIAN'), owner: await person('OWNER', u1.id) };
  }
  const elevator = (endsInDays: number, extra = {}) => ({
    kind: 'SERVICE' as const, category: 'elevator', title: 'سرویس ماهانهٔ آسانسور', vendor: 'آسانسور نمونه', vendorPhone: '021-88001122',
    endsOn: inDays(endsInDays), amountRial: '120000000', cycle: 'MONTH', noticeDays: 30, doc: { mime: 'application/pdf', dataBase64: PDF }, ...extra,
  });

  it('only the manager writes; residents see the cover without money or phone, the crew also the phone', async () => {
    const { b, manager, board, tech, owner } = await setup();
    await expect(contracts.create(b.id, elevator(200), board.id, board.roles)).rejects.toBeInstanceOf(ForbiddenException);
    const c = await contracts.create(b.id, elevator(200), manager.id, manager.roles);
    expect(c).toMatchObject({ number: 1, status: 'ACTIVE', amountRial: '120000000', hasDoc: true, vendorPhone: '02188001122' });
    const [mine] = await contracts.list(b.id, owner.roles);
    expect(mine).toMatchObject({ title: 'سرویس ماهانهٔ آسانسور', vendor: 'آسانسور نمونه', vendorPhone: null, status: 'ACTIVE' });
    expect(mine).not.toHaveProperty('amountRial');
    expect((await contracts.get(b.id, c.id, tech.roles)).vendorPhone).toBe('02188001122');
    await expect(contracts.doc(b.id, c.id, owner.roles)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await contracts.doc(b.id, c.id, board.roles)).mime).toBe('application/pdf');
    await expect(contracts.create(b.id, elevator(200, { doc: { mime: 'application/pdf', dataBase64: Buffer.from('not a pdf').toString('base64') } }), manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
    await expect(contracts.create(b.id, elevator(200, { startsOn: inDays(300) }), manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('tells the manager and the board once inside the notice window, and again (urgent, by text) when a permit lapses', async () => {
    const { b, manager, board, accountant } = await setup();
    const soon = await contracts.create(b.id, elevator(10), manager.id, manager.roles);
    const permit = await contracts.create(b.id, { kind: 'LICENSE', category: 'elevator', title: 'گواهی استاندارد آسانسور', endsOn: inDays(-2), noticeDays: 60 }, manager.id, manager.roles);
    await contracts.list(b.id, manager.roles);
    await contracts.list(b.id, board.roles); // a second read sends nothing new
    const told = (await inbox.list(b.id, board.id)).items.filter((n) => n.kind === 'contract');
    expect(told).toHaveLength(2);
    expect(told.find((n) => n.refId === soon.id)?.title).toContain('۱۰ روز دیگر');
    expect(told.find((n) => n.refId === permit.id)).toMatchObject({ urgent: true });
    expect(sent.filter((s) => s.startsWith(manager.phone))).toHaveLength(1);
    expect((await inbox.list(b.id, accountant.id)).items.filter((n) => n.kind === 'contract')).toHaveLength(0);
    expect(await contracts.summary(b.id, accountant.roles)).toMatchObject({ ending: 1, lapsed: 1, active: 0, next: { id: permit.id } });
  });

  it('a renewal carries the details over, silences the old one, and happens only once', async () => {
    const { b, manager } = await setup();
    const old = await contracts.create(b.id, elevator(5), manager.id, manager.roles);
    await expect(contracts.renew(b.id, old.id, { endsOn: inDays(3) }, manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
    const next = await contracts.renew(b.id, old.id, { endsOn: inDays(370), amountRial: '150000000' }, manager.id, manager.roles);
    expect(next).toMatchObject({ number: 2, status: 'ACTIVE', vendor: 'آسانسور نمونه', amountRial: '150000000', renews: { id: old.id } });
    expect(await contracts.get(b.id, old.id, manager.roles)).toMatchObject({ status: 'RENEWED', renewedBy: { id: next.id } });
    await expect(contracts.renew(b.id, old.id, { endsOn: inDays(400) }, manager.id, manager.roles)).rejects.toBeInstanceOf(ConflictException);
    // it warned once when it was written (5 days left); renewed, it never speaks again, not even when it lapses
    await prisma.contract.update({ where: { id: old.id }, data: { endsOn: new Date(Date.now() - 2 * DAY) } });
    await contracts.list(b.id, manager.roles);
    expect((await inbox.list(b.id, manager.id)).items.filter((n) => n.refId === old.id)).toHaveLength(1);
  });

  it('a new end date restarts the reminders; an early end stops them and is recorded once', async () => {
    const { b, manager } = await setup();
    const c = await contracts.create(b.id, elevator(7), manager.id, manager.roles);
    await contracts.list(b.id, manager.roles);
    expect((await prisma.contract.findUniqueOrThrow({ where: { id: c.id } })).warnedAt).not.toBeNull();
    await contracts.update(b.id, c.id, { endsOn: inDays(90) }, manager.id, manager.roles);
    expect((await prisma.contract.findUniqueOrThrow({ where: { id: c.id } })).warnedAt).toBeNull();
    const ended = await contracts.end(b.id, c.id, 'پیمانکار عوض شد', manager.id, manager.roles);
    expect(ended).toMatchObject({ status: 'ENDED', endedReason: 'پیمانکار عوض شد' });
    await expect(contracts.end(b.id, c.id, 'دوباره', manager.id, manager.roles)).rejects.toBeInstanceOf(ConflictException);
    await expect(contracts.renew(b.id, c.id, { endsOn: inDays(400) }, manager.id, manager.roles)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.auditEvent.count({ where: { buildingId: b.id, action: { startsWith: 'contract.' } } })).toBe(3);
  });
});
