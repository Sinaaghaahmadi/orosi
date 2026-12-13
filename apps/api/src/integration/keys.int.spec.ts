/**
 * «کلید امانتی» against PostgreSQL (skipped without DATABASE_URL): the unit announces or the desk writes in a key,
 * the desk never sees the code, wrong codes lock it, and handing it over without the code tells the unit by text.
 */
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { KeysService } from '../keys/keys.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const phone = () => `+98912${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;

describe.skipIf(!run)('keys left at the desk against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let keys: KeysService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    inbox = new InboxService(prisma, sms);
    keys = new KeysService(prisma, new AuditService(prisma), inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `ky-${t}`, name: `برج آزمون ${t}` } });
    const [u1, u2] = await Promise.all(['101', '102'].map((number) => prisma.unit.create({ data: { buildingId: b.id, number, floor: 1, areaM2: '100' } })));
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    return { b, u1, u2, tenant: await person('TENANT', u1.id), owner2: await person('OWNER', u2.id), lobby: await person('LOBBY'), staff: await person('STAFF') };
  }

  it('announced, received, and handed over with the code; the desk never sees it', async () => {
    const { b, tenant, owner2, lobby } = await setup();
    await expect(keys.announce(b.id, { kind: 'HANDOFF', label: 'در اصلی' }, tenant.id)).rejects.toBeInstanceOf(BadRequestException);
    const k = await keys.announce(b.id, { kind: 'HANDOFF', label: 'در اصلی', forName: 'خانم احمدی (نظافت)', days: 3 }, tenant.id);
    expect(k).toMatchObject({ status: 'EXPECTED', forName: 'خانم احمدی (نظافت)' });
    expect(k.code).toMatch(/^\d{6}$/);
    expect((await inbox.list(b.id, lobby.id)).items[0].title).toBe('واحد ۱۰۱ کلید به لابی می‌سپارد');
    expect(JSON.stringify(await inbox.list(b.id, lobby.id))).not.toContain(k.code!);
    const desk = await keys.desk(b.id, lobby.roles);
    expect(desk.keys[0]).not.toHaveProperty('code');
    await expect(keys.desk(b.id, owner2.roles)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(keys.give(b.id, k.id, { code: k.code, givenTo: 'خانم احمدی' }, lobby.id, lobby.roles)).rejects.toBeInstanceOf(ConflictException); // not at the desk yet
    sent.length = 0;
    await keys.receive(b.id, k.id, { slot: 'A-3' }, lobby.id, lobby.roles);
    const held = (await inbox.list(b.id, tenant.id)).items[0];
    expect(held.title).toBe('کلید شما در لابی است');
    expect(held.body).toContain('A-3');
    expect(sent.some((s) => s.startsWith(tenant.phone))).toBe(true);
    // neighbours cannot cancel, and once held it is no longer cancellable by anyone
    await expect(keys.cancel(b.id, k.id, owner2.id, owner2.roles)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(keys.cancel(b.id, k.id, tenant.id, tenant.roles)).rejects.toBeInstanceOf(ConflictException);
    const spoken = k.code!.split('').map((d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]).join('');
    expect(await keys.give(b.id, k.id, { code: spoken, givenTo: 'خانم احمدی' }, lobby.id, lobby.roles)).toEqual({ ok: true, withCode: true });
    expect((await inbox.list(b.id, tenant.id)).items[0]).toMatchObject({ title: 'کلید تحویل شد', urgent: false });
    await expect(keys.give(b.id, k.id, { code: k.code, givenTo: 'x' }, lobby.id, lobby.roles)).rejects.toBeInstanceOf(ConflictException);
  });

  it('five wrong codes lock the key; only a written reason hands it over, and the unit hears by text', async () => {
    const { b, u2, owner2, staff } = await setup();
    const k = await keys.dropOff(b.id, { unitId: u2.id, kind: 'SPARE', label: 'یدک در اصلی', slot: 'B-1' }, staff.id, staff.roles);
    expect(k.status).toBe('HELD');
    const code = (await keys.mine(b.id, owner2.id))[0].code!;
    expect((await inbox.list(b.id, owner2.id)).items[0].body).toContain(code.split('').map((d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]).join(''));
    const wrong = code === '111111' ? '222222' : '111111';
    for (let i = 0; i < 4; i++) await expect(keys.give(b.id, k.id, { code: wrong, givenTo: 'ناشناس' }, staff.id, staff.roles)).rejects.toThrow(/درست نیست/);
    sent.length = 0;
    await expect(keys.give(b.id, k.id, { code: wrong, givenTo: 'ناشناس' }, staff.id, staff.roles)).rejects.toThrow(/قفل/);
    expect(sent.some((s) => s.startsWith(owner2.phone))).toBe(true);
    // the right code no longer works
    await expect(keys.give(b.id, k.id, { code, givenTo: 'مالک' }, staff.id, staff.roles)).rejects.toThrow(/قفل/);
    expect((await keys.desk(b.id, staff.roles)).keys[0]).toMatchObject({ locked: true });
    sent.length = 0;
    expect(await keys.give(b.id, k.id, { givenTo: 'آقای مالک ۱۰۲', override: 'با مالک تماس گرفتم و کارت ملی را دیدم' }, staff.id, staff.roles)).toEqual({ ok: true, withCode: false });
    expect((await inbox.list(b.id, owner2.id)).items[0]).toMatchObject({ title: 'کلید شما بدون کد تحویل شد', urgent: true });
    expect(sent.some((s) => s.startsWith(owner2.phone))).toBe(true);
  });

  it('an expired handoff needs the unit asked again; a unit holds at most five keys; cancel before it arrives', async () => {
    const { b, tenant, lobby } = await setup();
    const k = await keys.announce(b.id, { kind: 'HANDOFF', label: 'در پشت‌بام', forName: 'تکنسین آنتن', days: 1 }, tenant.id);
    await keys.receive(b.id, k.id, {}, lobby.id, lobby.roles);
    await prisma.keyDeposit.update({ where: { id: k.id }, data: { validUntil: new Date(Date.now() - 60_000) } });
    expect((await keys.desk(b.id, lobby.roles)).keys.find((x) => x.id === k.id)).toMatchObject({ expired: true });
    await expect(keys.give(b.id, k.id, { code: k.code, givenTo: 'تکنسین' }, lobby.id, lobby.roles)).rejects.toThrow(/مهلت/);
    for (let i = 0; i < 4; i++) await keys.announce(b.id, { kind: 'SPARE', label: `یدک ${i}` }, tenant.id);
    await expect(keys.announce(b.id, { kind: 'SPARE', label: 'یکی دیگر' }, tenant.id)).rejects.toBeInstanceOf(ConflictException);
    const last = (await keys.mine(b.id, tenant.id)).find((x) => x.status === 'EXPECTED')!;
    await keys.cancel(b.id, last.id, tenant.id, tenant.roles);
    await keys.announce(b.id, { kind: 'SPARE', label: 'یکی دیگر' }, tenant.id);
  });
});
