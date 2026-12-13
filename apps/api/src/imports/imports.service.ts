import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { canInvite } from '../auth/invite-policy.js';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { analyze, type Analysis, type Existing, FIELDS, type Field, findHeaderRow, guessMapping, type Mapping, mappingProblems, type RowPlan } from './smart.js';
import { type Grid, readSheet, SheetError, writeXlsx } from './xlsx.js';

type Db = Prisma.TransactionClient | PrismaService;

export const MAX_FILE_BYTES = 700 * 1024;
export const MAX_ROWS = 2000;
const INVITE_DAYS = 30;

const ROLE_FA = { OWNER: 'مالک', TENANT: 'مستأجر', PROXY: 'نماینده' } as const;
const STATUS_FA = { ok: 'آماده', warn: 'با هشدار', error: 'خطا: وارد نمی‌شود', skip: 'رد شد' } as const;
const ACTION_FA = { add: 'افزوده می‌شود', invite: 'دعوت می‌شود', exists: 'از قبل عضو است', pending: 'دعوتش باز است', duplicate: 'تکراری', blocked: 'وارد نمی‌شود' } as const;
const UNIT_FA = { create: 'واحد جدید', same: 'بدون تغییر', update: 'به‌روزرسانی', keep: 'مقدار سامانه می‌ماند' } as const;

/**
 * Spreadsheet import of units and residents: upload → dry run (nothing written) → remap if needed → commit in
 * one transaction. The commit analyses the stored grid again against the building as it is at that moment, so
 * a unit or invite created between the preview and the commit is not created twice.
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  private async existing(db: Db, buildingId: string, phones: string[]): Promise<Existing> {
    const [units, members, invites, users] = await Promise.all([
      db.unit.findMany({ where: { buildingId }, select: { id: true, number: true, floor: true, areaM2: true } }),
      db.membership.findMany({ where: { buildingId, unitId: { not: null }, role: { in: ['OWNER', 'TENANT', 'PROXY'] } }, select: { role: true, unit: { select: { number: true } }, user: { select: { phone: true } } } }),
      db.invite.findMany({ where: { buildingId, usedAt: null, expiresAt: { gt: new Date() }, unitId: { not: null } }, select: { role: true, phone: true, unit: { select: { number: true } } } }),
      phones.length ? db.user.findMany({ where: { phone: { in: phones } }, select: { phone: true } }) : Promise.resolve([]),
    ]);
    return {
      units: new Map(units.map((u) => [u.number.toUpperCase(), { floor: u.floor, areaM2: u.areaM2.toString() }])),
      members: new Set(members.map((m) => `${m.unit!.number.toUpperCase()}|${m.user.phone}|${m.role}`)),
      invites: new Set(invites.map((i) => `${i.unit!.number.toUpperCase()}|${i.phone}|${i.role}`)),
      users: new Set(users.map((u) => u.phone)),
    };
  }

  /** Two passes: the first finds the phones in the file, so the second knows which already have an account. */
  private async run(db: Db, buildingId: string, grid: Grid, headerRow: number | null, mapping: Mapping, updateExisting: boolean): Promise<Analysis> {
    const draft = analyze(grid, headerRow, mapping, await this.existing(db, buildingId, []), { updateExisting });
    const phones = [...new Set(draft.rows.flatMap((r) => r.persons.map((p) => p.phone)))];
    return analyze(grid, headerRow, mapping, await this.existing(db, buildingId, phones), { updateExisting });
  }

  async upload(buildingId: string, actorId: string, input: { fileName: string; dataBase64: string }) {
    const buf = Buffer.from(input.dataBase64, 'base64');
    if (!buf.length) throw new BadRequestException('فایل خالی است.');
    if (buf.length > MAX_FILE_BYTES) throw new BadRequestException('فایل بزرگ‌تر از ۷۰۰ کیلوبایت است. ستون‌های اضافه یا برگه‌های دیگر را حذف کنید.');
    let grid: Grid;
    try { grid = readSheet(buf); } catch (e) {
      throw new BadRequestException(e instanceof SheetError ? e.message : 'فایل خوانده نشد. xlsx یا csv بفرستید.');
    }
    if (grid.length > MAX_ROWS + 20) throw new BadRequestException(`حداکثر ${MAX_ROWS} ردیف در هر بار بارگذاری.`);
    if (!grid.length) throw new BadRequestException('فایل هیچ داده‌ای ندارد.');
    const width = Math.max(...grid.map((r) => r.length));
    if (width > 40) throw new BadRequestException('فایل بیش از ۴۰ ستون دارد؛ برگه‌ی واحدها را جدا کنید.');
    const headerRow = findHeaderRow(grid);
    const guesses = guessMapping(grid, headerRow);
    const mapping: Mapping = guesses.map((g) => g.field);
    const analysis = await this.run(this.prisma, buildingId, grid, headerRow, mapping, false);
    const job = await this.prisma.importJob.create({
      data: { buildingId, actorId, fileName: input.fileName.slice(0, 120), grid, headerRow, mapping, summary: analysis.summary },
    });
    return this.view(job.id, buildingId, { guesses, analysis });
  }

  private async load(id: string, buildingId: string) {
    const job = await this.prisma.importJob.findFirst({ where: { id, buildingId } });
    if (!job) throw new NotFoundException('این بارگذاری پیدا نشد.');
    return job;
  }

  /** The job with its columns, mapping and row-by-row plan. */
  async view(id: string, buildingId: string, pre?: { guesses?: ReturnType<typeof guessMapping>; analysis?: Analysis }) {
    const job = await this.load(id, buildingId);
    const grid = job.grid as Grid;
    const mapping = job.mapping as Mapping;
    const guesses = pre?.guesses ?? guessMapping(grid, job.headerRow);
    const analysis = pre?.analysis ?? (job.status === 'DRAFT' ? await this.run(this.prisma, buildingId, grid, job.headerRow, mapping, job.updateExisting) : null);
    return {
      id: job.id,
      fileName: job.fileName,
      status: job.status,
      createdAt: job.createdAt,
      committedAt: job.committedAt,
      headerRow: job.headerRow,
      updateExisting: job.updateExisting,
      fields: FIELDS,
      columns: guesses.map((g) => ({ ...g, field: mapping[g.col] ?? null, by: mapping[g.col] === g.field ? g.by : mapping[g.col] ? 'manual' : null })),
      problems: mappingProblems(mapping),
      summary: (analysis?.summary ?? job.summary) as Analysis['summary'] & { committed?: { units: number; updated: number; added: number; invited: number; skipped: number } },
      rows: analysis?.rows ?? ((job.plan as RowPlan[] | null) ?? []),
    };
  }

  async remap(id: string, buildingId: string, input: { mapping: (Field | null)[]; headerRow?: number | null; updateExisting?: boolean }) {
    const job = await this.load(id, buildingId);
    if (job.status !== 'DRAFT') throw new ConflictException('این بارگذاری قبلاً ثبت یا کنار گذاشته شده است.');
    const grid = job.grid as Grid;
    const width = Math.max(0, ...grid.map((r) => r.length));
    const mapping = Array.from({ length: width }, (_, i) => input.mapping[i] ?? null);
    const headerRow = input.headerRow === undefined ? job.headerRow : input.headerRow;
    if (headerRow !== null && (headerRow < 0 || headerRow >= grid.length)) throw new BadRequestException('ردیف سرستون معتبر نیست.');
    const updateExisting = input.updateExisting ?? job.updateExisting;
    const analysis = await this.run(this.prisma, buildingId, grid, headerRow, mapping, updateExisting);
    await this.prisma.importJob.update({ where: { id }, data: { mapping, headerRow, updateExisting, summary: analysis.summary } });
    return this.view(id, buildingId, { analysis });
  }

  async discard(id: string, buildingId: string, actorId: string) {
    const r = await this.prisma.importJob.updateMany({ where: { id, buildingId, status: 'DRAFT' }, data: { status: 'DISCARDED' } });
    if (!r.count) throw new ConflictException('این بارگذاری دیگر پیش‌نویس نیست.');
    await this.audit.record(this.prisma, { buildingId, actorId, action: 'import.discard', targetType: 'ImportJob', targetId: id });
    return { ok: true };
  }

  async commit(id: string, buildingId: string, actorId: string, actorRoles: readonly Role[]) {
    const job = await this.load(id, buildingId);
    if (job.status !== 'DRAFT') throw new ConflictException('این بارگذاری قبلاً ثبت یا کنار گذاشته شده است.');
    const mapping = job.mapping as Mapping;
    const problems = mappingProblems(mapping);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    for (const r of ['OWNER', 'TENANT', 'PROXY'] as const) if (!canInvite(actorRoles, r)) throw new ForbiddenException('نقش شما اجازه‌ی افزودن ساکن را ندارد.');

    const result = await this.prisma.$transaction(async (tx) => {
      // one import per building at a time, and never the same job twice
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:import:' + buildingId}, 0))::text AS locked`;
      const claimed = await tx.importJob.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'COMMITTED', committedAt: new Date() } });
      if (!claimed.count) throw new ConflictException('این بارگذاری همین حالا ثبت شد.');

      const analysis = await this.run(tx, buildingId, job.grid as Grid, job.headerRow, mapping, job.updateExisting);
      const live = analysis.rows.filter((r) => r.status === 'ok' || r.status === 'warn');

      const toCreate = live.filter((r) => r.unitAction === 'create');
      if (toCreate.length) await tx.unit.createMany({ data: toCreate.map((r) => ({ buildingId, number: r.unit!, floor: r.floor!, areaM2: r.area!, block: r.block })), skipDuplicates: true });
      for (const r of live.filter((x) => x.unitAction === 'update'))
        await tx.unit.updateMany({ where: { buildingId, number: r.unit! }, data: { ...(r.floor !== null ? { floor: r.floor } : {}), ...(r.area !== null ? { areaM2: r.area } : {}) } });

      const units = new Map((await tx.unit.findMany({ where: { buildingId }, select: { id: true, number: true } })).map((u) => [u.number.toUpperCase(), u.id]));
      const people = live.flatMap((r) => r.persons.filter((p) => p.action === 'add' || p.action === 'invite').map((p) => ({ ...p, unitId: units.get(r.unit!)!, unit: r.unit! })));

      // phones with an account join at once; the rest get an invite they take up at first sign-in
      const users = new Map((await tx.user.findMany({ where: { phone: { in: [...new Set(people.map((p) => p.phone))] } }, select: { id: true, phone: true, displayName: true } })).map((u) => [u.phone, u]));
      const added: { userId: string; unit: string; role: keyof typeof ROLE_FA }[] = [];
      let invited = 0;
      const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 3600 * 1000);
      for (const p of people) {
        const u = users.get(p.phone);
        if (u) {
          const has = await tx.membership.findFirst({ where: { userId: u.id, buildingId, unitId: p.unitId, role: p.role } });
          if (!has) { await tx.membership.create({ data: { userId: u.id, buildingId, unitId: p.unitId, role: p.role } }); added.push({ userId: u.id, unit: p.unit, role: p.role }); }
          if (!u.displayName && p.name) { await tx.user.update({ where: { id: u.id }, data: { displayName: p.name } }); u.displayName = p.name; }
        } else {
          await tx.invite.create({ data: { buildingId, unitId: p.unitId, phone: p.phone, role: p.role, displayName: p.name, code: randomBytes(6).toString('base64url'), invitedById: actorId, expiresAt } });
          invited++;
        }
      }

      const summary = { ...analysis.summary, committed: { units: toCreate.length, updated: live.filter((x) => x.unitAction === 'update').length, added: added.length, invited, skipped: analysis.summary.error } };
      await tx.importJob.update({ where: { id }, data: { summary, plan: analysis.rows as unknown as Prisma.InputJsonValue } });
      await this.audit.record(tx, { buildingId, actorId, action: 'import.commit', targetType: 'ImportJob', targetId: id, payload: summary.committed });
      for (const a of added)
        await this.inbox.toUsers(buildingId, [a.userId], { kind: 'member', title: `به واحد ${faDigits(a.unit)} اضافه شدید`, body: `مدیر ساختمان شما را به‌عنوان ${ROLE_FA[a.role]} واحد ${faDigits(a.unit)} ثبت کرد.`, link: '/home', refType: 'ImportJob', refId: id }, tx);
      return summary;
    }, { timeout: 30_000 });
    return { id, status: 'COMMITTED' as const, summary: result };
  }

  async history(buildingId: string) {
    const jobs = await this.prisma.importJob.findMany({
      where: { buildingId },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, fileName: true, status: true, createdAt: true, committedAt: true, summary: true, actor: { select: { displayName: true } } },
    });
    return jobs;
  }

  /** The template: the columns the reader recognises best, two example rows, and a guide sheet. */
  template(): Buffer {
    const head = ['شماره واحد', 'بلوک', 'طبقه', 'متراژ', 'نام مالک', 'موبایل مالک', 'نام مستأجر', 'موبایل مستأجر'];
    return writeXlsx([
      {
        name: 'واحدها و ساکنان', header: true, rtl: true, widths: [14, 10, 8, 10, 22, 16, 22, 16],
        rows: [head, ['101', '', '1', '120', 'نمونه: علی رضایی', '09120000000', '', ''], ['102', '', '1', '95.5', 'نمونه: مریم احمدی', '09120000001', 'نمونه: سارا کریمی', '09120000002']],
      },
      {
        name: 'راهنما', rtl: true, widths: [28, 70],
        rows: [
          ['ستون', 'توضیح'],
          ['شماره واحد', 'لازم. عدد یا حرف، مثل 1204 یا A-12. «واحد ۱۲» هم خوانده می‌شود.'],
          ['بلوک', 'اختیاری. اگر یک شماره در چند بلوک تکرار شود، واحد با نام بلوک ثبت می‌شود (A-101).'],
          ['طبقه', 'اگر خالی بماند از شماره‌ی واحد حدس زده می‌شود (1204 ← طبقه 12). «همکف» و «زیرزمین» هم خوانده می‌شوند.'],
          ['متراژ', 'برای واحد جدید لازم است؛ شارژ به نسبت متراژ تقسیم می‌شود. ۱۲۵٫۵ یا 125/5 هم درست است.'],
          ['موبایل', 'موبایل ایران با هر نوشتاری: 0912…، 912…، +98… یا با ارقام فارسی. تلفن ثابت پذیرفته نمی‌شود.'],
          ['چیدمان دیگر', 'اگر برای هر نفر یک ردیف دارید، ستون‌های «نام»، «موبایل» و «نقش» (مالک، مستأجر، نماینده) کافی است.'],
          ['نام ستون‌ها', 'لازم نیست دقیقاً همین‌ها باشند؛ اُرُسی ستون‌ها را از نام و محتوایشان تشخیص می‌دهد و قبل از ثبت به شما نشان می‌دهد.'],
          ['ردیف‌های نمونه', 'دو ردیف «نمونه» را پیش از بارگذاری پاک کنید.'],
        ],
        header: true,
      },
    ]);
  }

  /** The file as uploaded, with a status and a reasons column on every row, coloured by outcome. */
  async report(id: string, buildingId: string): Promise<{ name: string; data: Buffer }> {
    const job = await this.load(id, buildingId);
    const grid = job.grid as Grid;
    const mapping = job.mapping as Mapping;
    const analysis = await this.run(this.prisma, buildingId, grid, job.headerRow, mapping, job.updateExisting);
    const width = Math.max(0, ...grid.map((r) => r.length));
    const byLine = new Map<number, RowPlan>(analysis.rows.map((r) => [r.line, r]));
    const start = job.headerRow === null ? 0 : job.headerRow + 1;
    const header = job.headerRow === null ? Array.from({ length: width }, (_, i) => `ستون ${i + 1}`) : Array.from({ length: width }, (_, i) => grid[job.headerRow!][i] ?? '');
    const rows: (string | null)[][] = [['ردیف', 'وضعیت', 'واحد', 'نتیجه', 'توضیح', ...header]];
    const tone: (null | 'bad' | 'warn' | 'ok')[] = [];
    for (let i = start; i < grid.length; i++) {
      const plan = byLine.get(i + 1);
      if (!plan) continue;
      const people = plan.persons.map((p) => `${ROLE_FA[p.role]} ${p.phone.replace('+98', '0')}: ${ACTION_FA[p.action]}`).join(' · ');
      rows.push([String(i + 1), STATUS_FA[plan.status], plan.unit, [plan.unitAction ? UNIT_FA[plan.unitAction] : '', people].filter(Boolean).join(' · '), plan.issues.map((x) => x.msg).join(' | '), ...Array.from({ length: width }, (_, c) => grid[i][c] ?? '')]);
      tone.push(plan.status === 'error' ? 'bad' : plan.status === 'warn' ? 'warn' : plan.status === 'ok' ? 'ok' : null);
    }
    const data = writeXlsx([{ name: 'گزارش بارگذاری', header: true, rtl: true, widths: [7, 14, 10, 34, 60, ...header.map(() => 16)], rows, tone }]);
    const base = job.fileName.replace(/\.(xlsx|csv|tsv|txt)$/i, '');
    return { name: `${base}-report.xlsx`, data };
  }
}
