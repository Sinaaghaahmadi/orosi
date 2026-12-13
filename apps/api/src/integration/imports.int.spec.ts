/**
 * Spreadsheet import against PostgreSQL (skipped without DATABASE_URL): a messy Persian sheet is read, mapped,
 * previewed without writing, committed once in a transaction, and reported back row by row.
 */
import { ConflictException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../common/audit.service.js';
import type { Role } from '../generated/prisma/enums.js';
import { ImportsService } from '../imports/imports.service.js';
import { readSheet, writeXlsx } from '../imports/xlsx.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const run = !!process.env.DATABASE_URL;
const tag = () => randomBytes(4).toString('hex');
const digits = () => String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const fa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

describe.skipIf(!run)('spreadsheet import against PostgreSQL', () => {
  let prisma: PrismaService;
  let inbox: InboxService;
  let imports: ImportsService;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    inbox = new InboxService(prisma);
    imports = new ImportsService(prisma, new AuditService(prisma), inbox);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('previews without writing, commits once, joins known phones, invites the rest, and reports', async () => {
    const t = tag();
    const b = await prisma.building.create({ data: { slug: `im-${t}`, name: `برج آزمون ${t}` } });
    const manager = await prisma.user.create({ data: { phone: `+98912${digits()}` } });
    await prisma.membership.create({ data: { userId: manager.id, buildingId: b.id, role: 'MANAGER' } });
    await prisma.unit.create({ data: { buildingId: b.id, number: '101', floor: 1, areaM2: '100' } });
    const known = await prisma.user.create({ data: { phone: `+98935${digits()}` } });
    const p1 = `0912${digits()}`;
    const p2 = `912${digits()}`; // Excel dropped the zero
    const sheet = writeXlsx([{ name: 'Sheet1', rows: [
      ['فهرست ساکنین'],
      [],
      ['شماره‌ي واحد', 'طبقه', 'متراژ', 'نام مالک', 'موبايل مالک', 'نام مستأجر', 'موبایل مستاجر'],
      ['101', '1', '100', 'علي رضايي', fa(p1), '', ''],
      ['واحد ۲۰۴', '', '۹۵٫۵', 'مریم', known.phone, 'سارا', p2],
      ['301', 'سوم', '', 'رضا', '02188776655', '', ''],
      ['جمع', '', '295', '', '', '', ''],
    ] }]);
    const up = await imports.upload(b.id, manager.id, { fileName: 'residents.xlsx', dataBase64: sheet.toString('base64') });
    expect(up.headerRow).toBe(2);
    expect(up.columns.map((c) => c.field)).toEqual(['unit', 'floor', 'area', 'ownerName', 'ownerPhone', 'tenantName', 'tenantPhone']);
    expect(up.rows.map((r) => r.status)).toEqual(['ok', 'ok', 'error', 'skip']);
    expect(up.summary).toMatchObject({ unitsNew: 1, unitsSame: 1, peopleAdd: 1, peopleInvite: 2, error: 1 });
    // a dry run writes nothing
    expect(await prisma.unit.count({ where: { buildingId: b.id } })).toBe(1);

    // remap: drop the tenant phone column and the plan follows
    const re = await imports.remap(up.id, b.id, { mapping: ['unit', 'floor', 'area', 'ownerName', 'ownerPhone', 'tenantName', null] });
    expect(re.summary.peopleInvite).toBe(1);
    await imports.remap(up.id, b.id, { mapping: up.columns.map((c) => c.field) });

    const roles: Role[] = ['MANAGER'];
    const done = await imports.commit(up.id, b.id, manager.id, roles);
    expect(done.summary.committed).toMatchObject({ units: 1, added: 1, invited: 2, skipped: 1 });
    await expect(imports.commit(up.id, b.id, manager.id, roles)).rejects.toBeInstanceOf(ConflictException);

    const u204 = await prisma.unit.findFirstOrThrow({ where: { buildingId: b.id, number: '204' } });
    expect(u204).toMatchObject({ floor: 2 });
    expect(u204.areaM2.toString()).toBe('95.5');
    expect(await prisma.membership.findFirst({ where: { userId: known.id, unitId: u204.id, role: 'OWNER' } })).not.toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: known.id } })).displayName).toBe('مریم');
    const invites = await prisma.invite.findMany({ where: { buildingId: b.id }, orderBy: { phone: 'asc' } });
    expect(invites.map((i) => [i.phone, i.role, i.displayName]).sort()).toEqual([[`+98${p1.slice(1)}`, 'OWNER', 'علی رضایی'], [`+98${p2}`, 'TENANT', 'سارا']].sort());
    expect((await inbox.list(b.id, known.id)).items[0].title).toBe('به واحد ۲۰۴ اضافه شدید');

    // the same file again: nothing new to do
    const again = await imports.upload(b.id, manager.id, { fileName: 'residents.xlsx', dataBase64: sheet.toString('base64') });
    expect(again.summary).toMatchObject({ unitsNew: 0, peopleAdd: 0, peopleInvite: 0, peopleExisting: 3 });
    await imports.discard(again.id, b.id, manager.id);

    const report = await imports.report(up.id, b.id);
    const rows = readSheet(report.data);
    expect(rows[0].slice(0, 5)).toEqual(['ردیف', 'وضعیت', 'واحد', 'نتیجه', 'توضیح']);
    expect(rows.find((r) => r[0] === '6')?.[4]).toMatch(/تلفن ثابت/);
    expect((await imports.history(b.id)).map((h) => h.status)).toEqual(['DISCARDED', 'COMMITTED']);
  });
});
