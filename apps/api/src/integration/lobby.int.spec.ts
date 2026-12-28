/**
 * «لابی‌من», the inbox and the technician against PostgreSQL (skipped without DATABASE_URL). Each test builds its own building.
 */
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../auth/sms.service.js';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { LobbyService } from '../lobby/lobby.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RequestsService } from '../requests/requests.service.js';
import { phone } from './phone.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const H = 3600_000;
const OFF = 210 * 60_000;
const today = () => new Date(Date.now() + OFF).toISOString().slice(0, 10);
/** Saturday = 0, like the Persian week */
const todayWd = () => (new Date(Date.now() + OFF).getUTCDay() + 1) % 7;
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const nowMin = () => { const d = new Date(Date.now() + OFF); return d.getUTCHours() * 60 + d.getUTCMinutes(); };

describe.skipIf(!run)('lobby, inbox and technician against PostgreSQL', () => {
  let prisma: PrismaService;
  let lobby: LobbyService;
  let inbox: InboxService;
  let requests: RequestsService;
  const sent: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const sms = new SmsService();
    sms.notify = async (p: string, t: string) => (sent.push(`${p}|${t}`), true);
    const audit = new AuditService(prisma);
    inbox = new InboxService(prisma, sms);
    lobby = new LobbyService(prisma, audit, inbox);
    requests = new RequestsService(prisma, audit, sms, inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function setup() {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `lb-${t}`, name: `برج آزمون ${t}` } });
    const units = await Promise.all(
      [['101', 'الف'], ['102', 'الف'], ['201', 'ب']].map(([number, block]) => prisma.unit.create({ data: { buildingId: b.id, number, floor: 1, areaM2: '100', block } })),
    );
    const person = async (role: Role, unitId?: string) => {
      const u = await prisma.user.create({ data: { phone: phone(), displayName: `${role}-${t}` } });
      await prisma.membership.create({ data: { userId: u.id, buildingId: b.id, role, unitId } });
      return { id: u.id, phone: u.phone, roles: [role] as Role[] };
    };
    return {
      b,
      units,
      owner1: await person('OWNER', units[0].id),
      tenant1: await person('TENANT', units[0].id),
      owner2: await person('OWNER', units[1].id),
      owner3: await person('OWNER', units[2].id),
      desk: await person('LOBBY'),
      manager: await person('MANAGER'),
      board: await person('BOARD'),
      tech: await person('TECHNICIAN'),
      staff: await person('STAFF'),
    };
  }
  const inboxOf = async (b: string, u: string) => (await inbox.list(b, u)).items;

  it('a package reaches whoever lives there, needs its code, and the unit gets a receipt', async () => {
    const { b, units, owner1, tenant1, desk, owner2 } = await setup();
    const logged = await lobby.logPackage(b.id, { unitId: units[0].id, carrier: 'پست', shelf: 'B2' }, desk.id, desk.roles);
    expect(logged).not.toHaveProperty('code');
    expect((await lobby.desk(b.id, desk.roles)).packages[0]).not.toHaveProperty('code');
    // the resident sees the code in their own lobby page
    const p = (await lobby.mine(b.id, tenant1.id)).packages[0];
    expect(p.code).toMatch(/^\d{4}$/);
    // a tenant lives there, so the tenant hears, not the owner
    expect((await inboxOf(b.id, tenant1.id))[0].title).toContain('مرسوله');
    expect(await inboxOf(b.id, owner1.id)).toHaveLength(0);
    await expect(lobby.logPackage(b.id, { unitId: units[0].id }, owner2.id, owner2.roles)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(lobby.pickup(b.id, p.id, { code: '0000' === p.code ? '1111' : '0000', by: 'همسایه' }, desk.id, desk.roles)).rejects.toBeInstanceOf(BadRequestException);
    // Persian digits are fine
    const fa = p.code!.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    await lobby.pickup(b.id, p.id, { code: fa, by: 'آرش' }, desk.id, desk.roles);
    await expect(lobby.pickup(b.id, p.id, { code: p.code, by: 'آرش' }, desk.id, desk.roles)).rejects.toBeInstanceOf(ConflictException);
    expect((await inboxOf(b.id, tenant1.id))[0].title).toBe('مرسوله تحویل شد');
    // without a code the desk has to say why, and the unit reads it
    const q = await lobby.logPackage(b.id, { unitId: units[1].id }, desk.id, desk.roles);
    await expect(lobby.pickup(b.id, q.id, { by: 'خانم رضایی', override: 'باشه' }, desk.id, desk.roles)).rejects.toBeInstanceOf(BadRequestException);
    await lobby.pickup(b.id, q.id, { by: 'خانم رضایی', override: 'مادر ساکن؛ تلفنی تأیید شد' }, desk.id, desk.roles);
    expect((await inboxOf(b.id, owner2.id))[0].body).toContain('بدون کد');
  });

  it('lists perishables before regular packages, while preserving arrival order within each group', async () => {
    const { b, units, desk } = await setup();
    const regularOld = await lobby.logPackage(b.id, { unitId: units[0].id }, desk.id, desk.roles);
    const regularNew = await lobby.logPackage(b.id, { unitId: units[0].id }, desk.id, desk.roles);
    const perishableOld = await lobby.logPackage(b.id, { unitId: units[1].id, perishable: true }, desk.id, desk.roles);
    const perishableNew = await lobby.logPackage(b.id, { unitId: units[1].id, perishable: true }, desk.id, desk.roles);
    const base = Date.now();
    await Promise.all([
      prisma.package.update({ where: { id: regularOld.id }, data: { createdAt: new Date(base - 4 * H) } }),
      prisma.package.update({ where: { id: regularNew.id }, data: { createdAt: new Date(base - 3 * H) } }),
      prisma.package.update({ where: { id: perishableOld.id }, data: { createdAt: new Date(base - 2 * H) } }),
      prisma.package.update({ where: { id: perishableNew.id }, data: { createdAt: new Date(base - H) } }),
    ]);
    const rows = (await lobby.desk(b.id, desk.roles)).packages;
    expect(rows.map((p) => p.id)).toEqual([perishableOld.id, perishableNew.id, regularOld.id, regularNew.id]);
  });

  it('reminds once about a package left too long, sooner for perishables', async () => {
    const { b, units, desk, owner2 } = await setup();
    const p = await lobby.logPackage(b.id, { unitId: units[1].id, perishable: true }, desk.id, desk.roles);
    const s = await lobby.logPackage(b.id, { unitId: units[1].id }, desk.id, desk.roles);
    await prisma.package.update({ where: { id: p.id }, data: { createdAt: new Date(Date.now() - 4 * H) } });
    await prisma.package.update({ where: { id: s.id }, data: { createdAt: new Date(Date.now() - 4 * H) } });
    const before = (await inboxOf(b.id, owner2.id)).length;
    await lobby.desk(b.id, desk.roles);
    await lobby.desk(b.id, desk.roles);
    const after = await inboxOf(b.id, owner2.id);
    expect(after.length - before).toBe(1);
    expect(after[0].refId).toBe(p.id);
    expect((await lobby.desk(b.id, desk.roles)).stats).toMatchObject({ packages: 2, perishable: 1 });
  });

  it('asks the unit about a visitor; the answer goes back to the desk', async () => {
    const { b, units, desk, staff, owner2, owner3 } = await setup();
    const v = await lobby.announce(b.id, { unitId: units[1].id, name: 'آقای کریمی', kind: 'GUEST' }, desk.id, desk.roles);
    expect(v.status).toBe('ASKING');
    const ask = (await inboxOf(b.id, owner2.id))[0];
    expect(ask).toMatchObject({ kind: 'visit-ask', urgent: true, refId: v.id });
    expect(sent.some((x) => x.startsWith(owner2.phone))).toBe(true);
    // another unit cannot answer
    await expect(lobby.answer(b.id, v.id, { answer: 'ADMIT' }, owner3.id)).rejects.toThrow();
    await lobby.answer(b.id, v.id, { answer: 'WAIT', note: 'دو دقیقه' }, owner2.id);
    const deskHeard = await inboxOf(b.id, desk.id);
    expect(deskHeard[0].title).toContain('صبر کنند');
    expect((await inboxOf(b.id, staff.id))[0].title).toContain('صبر کنند');
    // letting them up without the unit's yes needs a note
    await expect(lobby.deskMove(b.id, v.id, { to: 'ADMITTED' }, desk.id, desk.roles)).rejects.toBeInstanceOf(BadRequestException);
    await lobby.answer(b.id, v.id, { answer: 'ADMIT' }, owner2.id);
    await expect(lobby.answer(b.id, v.id, { answer: 'DECLINE' }, owner2.id)).rejects.toBeInstanceOf(ConflictException);
    await lobby.deskMove(b.id, v.id, { to: 'LEFT' }, desk.id, desk.roles);
    expect((await prisma.visit.findUniqueOrThrow({ where: { id: v.id } })).leftAt).not.toBeNull();
  });

  it('a unit in its quiet hours gets the app notice but no SMS, unless it is urgent', async () => {
    const { b, units, desk, owner3 } = await setup();
    const n = nowMin();
    await lobby.setDeskNote(b.id, { quietFrom: hhmm(n + 1440 - 30), quietTo: hhmm(n + 30), text: 'زنگ نزنید؛ بچه خواب است' }, owner3.id);
    sent.length = 0;
    await lobby.logPackage(b.id, { unitId: units[2].id }, desk.id, desk.roles);
    expect((await inboxOf(b.id, owner3.id)).length).toBe(1);
    expect(sent.filter((x) => x.startsWith(owner3.phone))).toHaveLength(0);
    await lobby.logPackage(b.id, { unitId: units[2].id, perishable: true }, desk.id, desk.roles);
    expect(sent.filter((x) => x.startsWith(owner3.phone))).toHaveLength(1);
    const d = await lobby.desk(b.id, desk.roles);
    expect(d.units.find((u) => u.id === units[2].id)?.deskNote).toMatchObject({ quietNow: true, text: 'زنگ نزنید؛ بچه خواب است' });
    await expect(lobby.setDeskNote(b.id, { quietFrom: '22:00' }, owner3.id)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('a standing pass admits at once on its weekdays only; expected guests show on the desk', async () => {
    const { b, units, desk, owner2, owner3 } = await setup();
    const p = await lobby.addPass(b.id, { name: 'پرستار', days: [todayWd()] }, owner2.id);
    const other = await lobby.addPass(b.id, { name: 'معلم', days: [(todayWd() + 1) % 7] }, owner2.id);
    await expect(lobby.addPass(b.id, { name: 'x', days: [7] }, owner2.id)).rejects.toBeInstanceOf(BadRequestException);
    await expect(lobby.addPass(b.id, { name: 'x', unitId: units[1].id }, owner3.id)).rejects.toBeInstanceOf(ForbiddenException);
    const d = await lobby.desk(b.id, desk.roles);
    expect(d.passes.map((x) => x.id)).toEqual([p.id]);
    await expect(lobby.announce(b.id, { unitId: units[1].id, name: '', passId: other.id }, desk.id, desk.roles)).rejects.toBeInstanceOf(BadRequestException);
    await expect(lobby.announce(b.id, { unitId: units[2].id, name: '', passId: p.id }, desk.id, desk.roles)).rejects.toBeInstanceOf(BadRequestException);
    const v = await lobby.announce(b.id, { unitId: units[1].id, name: '', passId: p.id }, desk.id, desk.roles);
    expect(v).toMatchObject({ status: 'ADMITTED', name: 'پرستار' });
    expect((await inboxOf(b.id, owner2.id))[0].kind).toBe('visit');

    const e = await lobby.expect(b.id, { name: 'خاله مریم', on: today() }, owner3.id);
    await expect(lobby.expect(b.id, { name: 'x', on: '2020-01-01' }, owner3.id)).rejects.toBeInstanceOf(BadRequestException);
    expect((await lobby.desk(b.id, desk.roles)).visits.some((x) => x.id === e.id && x.status === 'EXPECTED')).toBe(true);
    await lobby.deskMove(b.id, e.id, { to: 'ADMITTED' }, desk.id, desk.roles);
    expect((await inboxOf(b.id, owner3.id))[0].title).toContain('خاله مریم');
    await lobby.revokePass(b.id, p.id, owner2.id, owner2.roles);
    expect((await lobby.desk(b.id, desk.roles)).passes).toHaveLength(0);
  });

  it('notices go to a block or chosen units, and count who read them', async () => {
    const { b, units, desk, tenant1, owner1, owner2, owner3, tech } = await setup();
    const r = await lobby.sendNotice(b.id, { title: 'قطعی آب بلوک الف', body: 'فردا ۹ تا ۱۲', audience: { blocks: ['الف'] } }, desk.id, desk.roles);
    expect(r).toMatchObject({ units: 2, people: 2 });
    expect((await inboxOf(b.id, tenant1.id))[0].title).toBe('قطعی آب بلوک الف');
    expect(await inboxOf(b.id, owner1.id)).toHaveLength(0);
    expect(await inboxOf(b.id, owner3.id)).toHaveLength(0);
    await inbox.read(b.id, owner2.id);
    expect((await lobby.notices(b.id))[0]).toMatchObject({ recipients: 2, read: 1 });
    await lobby.sendNotice(b.id, { title: 'بستهٔ بزرگ', audience: { units: [units[2].id] } }, desk.id, desk.roles);
    expect(await inbox.count(b.id, owner3.id)).toEqual({ unread: 1 });
    await expect(lobby.sendNotice(b.id, { title: 'x', audience: { blocks: ['ج'] } }, desk.id, desk.roles)).rejects.toBeInstanceOf(BadRequestException);
    await expect(lobby.sendNotice(b.id, { title: 'x', audience: { all: true } }, tech.id, tech.roles)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('an incident in the shift log reaches the manager and the board; the log cannot be rewritten', async () => {
    const { b, desk, manager, board } = await setup();
    const n = await lobby.addLog(b.id, { kind: 'incident', text: 'آب از سقف پارکینگ چکه می‌کند' }, desk.id, desk.roles);
    expect((await inboxOf(b.id, manager.id))[0]).toMatchObject({ kind: 'incident', urgent: true });
    expect((await inboxOf(b.id, board.id))[0].kind).toBe('incident');
    await expect(prisma.shiftNote.update({ where: { id: n.id }, data: { text: 'هیچ' } })).rejects.toThrow();
  });

  it('a technician hears about a new job, can close only their own, and the manager hears it is done', async () => {
    const { b, owner1, tenant1, manager, tech, staff } = await setup();
    const leak = { kind: 'REPAIR' as const, category: 'plumbing', scope: 'UNIT' as const, title: 'چکه‌ی شیر آشپزخانه' };
    const a = (await requests.create(b.id, leak, owner1.id, owner1.roles)).request!;
    const c = (await requests.create(b.id, { ...leak, title: 'لولهٔ حمام' }, tenant1.id, tenant1.roles)).request!;
    expect((await requests.assignees(b.id)).some((x: { id: string }) => x.id === tech.id)).toBe(true);
    await requests.assign(b.id, a.id, { assigneeId: tech.id }, manager.id, manager.roles);
    await requests.assign(b.id, c.id, { assigneeId: staff.id }, manager.id, manager.roles);
    const job = (await inboxOf(b.id, tech.id))[0];
    expect(job).toMatchObject({ kind: 'job', refId: a.id });
    expect(job.body).toContain('واحد 101');
    await expect(requests.move(b.id, c.id, 'DONE', undefined, tech.id, tech.roles)).rejects.toBeInstanceOf(ForbiddenException);
    const before = (await inboxOf(b.id, manager.id)).length;
    await requests.move(b.id, a.id, 'DONE', 'واشر عوض شد', tech.id, tech.roles);
    const m = await inboxOf(b.id, manager.id);
    expect(m.length).toBeGreaterThan(before);
    expect(m.some((x) => x.title.startsWith('کار انجام شد'))).toBe(true);
    // and the requester hears too, in the app
    expect((await inboxOf(b.id, owner1.id)).some((x) => x.refId === a.id)).toBe(true);
  });
});
