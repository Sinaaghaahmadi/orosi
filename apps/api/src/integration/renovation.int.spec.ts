/**
 * «مجوز بازسازی» against PostgreSQL (skipped without DATABASE_URL): the owner asks, a tenant cannot, the office
 * decides once, the desk sees approved crews only, and loud work reaches the floors around it.
 */
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RenovationService } from '../renovation/renovation.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const ymd = (days: number) => new Date(Date.now() + 210 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!run)('renovation permits against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let permits: RenovationService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    inbox = new InboxService(prisma, sms);
    permits = new RenovationService(prisma, new AuditService(prisma), inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `rn-${t}`, name: `برج آزمون ${t}` } });
    const unit = (number: string, floor: number, block: string) => prisma.unit.create({ data: { buildingId: b.id, number, floor, areaM2: '100', block } });
    const [u5, u4, u6, u8, b5] = await Promise.all([unit('501', 5, 'A'), unit('401', 4, 'A'), unit('601', 6, 'A'), unit('801', 8, 'A'), unit('B501', 5, 'B')]);
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    return {
      b, u5, owner: await person('OWNER', u5.id), tenant: await person('TENANT', u5.id), below: await person('OWNER', u4.id), above: await person('TENANT', u6.id),
      far: await person('OWNER', u8.id), otherBlock: await person('OWNER', b5.id), manager: await person('MANAGER'), board: await person('BOARD'), lobby: await person('LOBBY'),
    };
  }
  const base = { scope: ['DEMOLITION', 'PLUMBING'], description: 'تعویض لوله‌های آشپزخانه و برداشتن کاشی دیوار', contractor: 'آقای رضایی', contractorPhone: '09125550000', crew: 3, startsOn: ymd(1), endsOn: ymd(10) };

  it('the owner asks; a tenant cannot; dates and hours are checked; the office hears', async () => {
    const { b, owner, tenant, manager, board } = await setup();
    await expect(permits.create(b.id, base, tenant.id)).rejects.toThrow(/مالک واحد/);
    await expect(permits.create(b.id, { ...base, startsOn: ymd(-2) }, owner.id)).rejects.toBeInstanceOf(BadRequestException);
    await expect(permits.create(b.id, { ...base, endsOn: ymd(120) }, owner.id)).rejects.toThrow(/۹۰ روز/);
    await expect(permits.create(b.id, { ...base, hoursFrom: '06:00' }, owner.id)).rejects.toThrow(/۰۷:۰۰/);
    await expect(permits.create(b.id, { ...base, scope: ['NOPE'] }, owner.id)).rejects.toBeInstanceOf(BadRequestException);
    const p = await permits.create(b.id, base, owner.id);
    expect(p).toMatchObject({ number: 1, status: 'REQUESTED', phase: 'REQUESTED', days: 10, hoursFrom: '08:00', scopeFa: ['تخریب', 'لوله‌کشی'] });
    for (const who of [manager, board]) expect((await inbox.list(b.id, who.id)).items[0].title).toContain('مجوز بازسازی واحد ۵۰۱');
    // the tenant sees the unit's permit but cannot cancel it
    expect((await permits.mine(b.id, tenant.id)).permits).toHaveLength(1);
    expect((await permits.mine(b.id, tenant.id)).canAsk).toHaveLength(0);
    await expect(permits.cancel(b.id, p.id, tenant.id, tenant.roles)).rejects.toBeInstanceOf(ForbiddenException);
    await permits.create(b.id, { ...base, scope: ['PAINT'] }, owner.id);
    await expect(permits.create(b.id, { ...base, scope: ['PAINT'] }, owner.id)).rejects.toBeInstanceOf(ConflictException);
  });

  it('approval: decided once, the unit and desk hear, and loud work reaches the floors around it only', async () => {
    const { b, owner, tenant, below, above, far, otherBlock, manager, lobby } = await setup();
    const p = await permits.create(b.id, base, owner.id);
    await expect(permits.list(b.id, owner.roles)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await permits.list(b.id, lobby.roles)).toHaveLength(0); // not approved yet
    await expect(permits.get(b.id, p.id, lobby.id, lobby.roles)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(permits.decide(b.id, p.id, { approve: true }, owner.id, owner.roles)).rejects.toBeInstanceOf(ForbiddenException);
    sent.length = 0;
    const ok = await permits.decide(b.id, p.id, { approve: true, conditions: 'نخاله تا ساعت ۱۸ از لابی خارج شود', endsOn: ymd(7) }, manager.id, manager.roles);
    expect(ok).toMatchObject({ status: 'APPROVED', phase: 'UPCOMING', days: 7, conditions: 'نخاله تا ساعت ۱۸ از لابی خارج شود' });
    await expect(permits.decide(b.id, p.id, { approve: false, reason: 'دیر شد' }, manager.id, manager.roles)).rejects.toBeInstanceOf(ConflictException);
    expect((await inbox.list(b.id, owner.id)).items[0].title).toBe('مجوز بازسازی تأیید شد');
    expect(sent.some((s) => s.startsWith(owner.phone))).toBe(true);
    expect((await inbox.list(b.id, lobby.id)).items[0].body).toContain('آقای رضایی');
    for (const n of [below, above]) expect((await inbox.list(b.id, n.id)).items[0]?.title).toBe('کار ساختمانی در واحد ۵۰۱');
    for (const n of [far, otherBlock]) expect((await inbox.list(b.id, n.id)).items).toHaveLength(0);
    // the tenant lives there: hears as a neighbour would not, but sees it in the unit's list
    expect((await permits.mine(b.id, tenant.id)).permits[0].status).toBe('APPROVED');
    const desk = await permits.list(b.id, lobby.roles);
    expect(desk[0]).toMatchObject({ id: p.id, contractor: 'آقای رضایی', crew: 3 });
    expect((await permits.get(b.id, p.id, lobby.id, lobby.roles)).id).toBe(p.id);
    await permits.done(b.id, p.id, owner.id, owner.roles);
    expect(await permits.list(b.id, lobby.roles)).toHaveLength(0);
    await expect(permits.done(b.id, p.id, owner.id, owner.roles)).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejection needs a reason; quiet work tells no neighbours; a cancelled approval tells the desk', async () => {
    const { b, owner, below, manager, lobby } = await setup();
    const p = await permits.create(b.id, { ...base, scope: ['PAINT'] }, owner.id);
    await expect(permits.decide(b.id, p.id, { approve: false }, manager.id, manager.roles)).rejects.toBeInstanceOf(BadRequestException);
    const no = await permits.decide(b.id, p.id, { approve: false, reason: 'نام پیمانکار و بیمهٔ کارگران را بنویسید' }, manager.id, manager.roles);
    expect(no).toMatchObject({ status: 'REJECTED', reason: 'نام پیمانکار و بیمهٔ کارگران را بنویسید' });
    expect((await inbox.list(b.id, owner.id)).items[0].title).toBe('درخواست مجوز بازسازی رد شد');
    const q = await permits.create(b.id, { ...base, scope: ['PAINT', 'ELECTRICAL'] }, owner.id);
    await permits.decide(b.id, q.id, { approve: true }, manager.id, manager.roles);
    expect((await inbox.list(b.id, below.id)).items).toHaveLength(0);
    await permits.cancel(b.id, q.id, owner.id, owner.roles);
    expect((await inbox.list(b.id, lobby.id)).items[0].title).toBe('مجوز بازسازی واحد ۵۰۱ لغو شد');
    await expect(permits.cancel(b.id, q.id, owner.id, owner.roles)).rejects.toBeInstanceOf(ConflictException);
  });
});
