import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import type { KeyKind, Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkCode, HANDOFF_DAYS, HANDOFF_MAX_DAYS, KEYS_PER_UNIT, MAX_TRIES } from './policy.js';

const DAY = 86_400_000;
const RESIDENT: Role[] = ['OWNER', 'TENANT', 'PROXY'];
const DESK: Role[] = ['LOBBY', 'STAFF', 'MANAGER', 'BOARD', 'ADMIN'];
const is = (roles: Role[], set: Role[]) => roles.some((r) => set.includes(r));
const include = { unit: { select: { id: true, number: true, block: true } }, createdBy: { select: { displayName: true } } } as const;

type KeyRow = {
  id: string; number: number; kind: KeyKind; label: string; forName: string | null; forPhone: string | null; validUntil: Date | null; code: string; slot: string | null;
  status: string; tries: number; receivedAt: Date | null; givenAt: Date | null; givenTo: string | null; override: string | null; createdAt: Date;
  unit: { id: string; number: string; block: string | null }; createdBy: { displayName: string | null };
};
export type KeyInput = { unitId?: string; kind: KeyKind; label: string; forName?: string; forPhone?: string; days?: number; slot?: string };

/** «کلید امانتی»: keys a unit leaves at the desk, for one named person or as a spare; handed out against a code. */
@Injectable()
export class KeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  // ---------- the unit ----------

  async mine(buildingId: string, userId: string) {
    const units = await this.unitsOf(buildingId, userId);
    const rows = await this.prisma.keyDeposit.findMany({ where: { unitId: { in: units }, OR: [{ status: { in: ['EXPECTED', 'HELD'] } }, { createdAt: { gt: new Date(Date.now() - 30 * DAY) } }] }, include, orderBy: { createdAt: 'desc' } });
    return rows.map((k) => this.view(k, true));
  }

  /** The unit says it is bringing a key; the desk is told what and for whom, never the code. */
  async announce(buildingId: string, input: KeyInput, userId: string) {
    const unitId = await this.residentUnit(buildingId, userId, input.unitId);
    const k = await this.create(buildingId, unitId, input, userId, 'EXPECTED');
    await this.inbox.toRoles(buildingId, { in: ['LOBBY'] }, {
      kind: 'key', refType: 'key', refId: k.id, link: '/keys',
      title: `واحد ${faDigits(k.unit.number)} کلید به لابی می‌سپارد`, body: this.what(k),
    }, undefined, userId);
    return this.view(k, true);
  }

  async cancel(buildingId: string, id: string, userId: string, roles: Role[]) {
    const k = await this.load(buildingId, id);
    if (!is(roles, DESK) && !(await this.unitsOf(buildingId, userId)).includes(k.unit.id)) throw new ForbiddenException();
    const r = await this.prisma.keyDeposit.updateMany({ where: { id, status: 'EXPECTED' }, data: { status: 'CANCELED' } });
    if (r.count !== 1) throw new ConflictException(k.status === 'HELD' ? 'کلید در لابی است؛ برای پس گرفتن، کد را در لابی بگویید' : 'این کلید دیگر باز نیست');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'key.cancel', targetType: 'KeyDeposit', targetId: id, payload: {} });
    return { ok: true };
  }

  // ---------- the desk ----------

  async desk(buildingId: string, roles: Role[]) {
    if (!is(roles, DESK)) throw new ForbiddenException();
    const [rows, units] = await Promise.all([
      this.prisma.keyDeposit.findMany({ where: { buildingId, OR: [{ status: { in: ['EXPECTED', 'HELD'] } }, { givenAt: { gt: new Date(Date.now() - 2 * DAY) } }] }, include, orderBy: [{ status: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.unit.findMany({ where: { buildingId }, select: { id: true, number: true, block: true }, orderBy: { number: 'asc' } }),
    ]);
    return { keys: rows.map((k) => this.view(k, false)), units };
  }

  /** The key reaches the desk: one the unit announced, or one dropped off without notice (the desk writes it in). */
  async receive(buildingId: string, id: string, input: { slot?: string }, userId: string, roles: Role[]) {
    if (!is(roles, DESK)) throw new ForbiddenException();
    const slot = input.slot?.trim().slice(0, 20) || null;
    const r = await this.prisma.keyDeposit.updateMany({ where: { id, buildingId, status: 'EXPECTED' }, data: { status: 'HELD', slot, receivedAt: new Date(), handledById: userId } });
    if (r.count !== 1) throw new ConflictException('این کلید منتظر رسیدن نیست');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'key.receive', targetType: 'KeyDeposit', targetId: id, payload: { slot } });
    const k = await this.load(buildingId, id);
    await this.tellHeld(buildingId, k);
    return this.view(k, false);
  }

  async dropOff(buildingId: string, input: KeyInput & { unitId: string }, userId: string, roles: Role[]) {
    if (!is(roles, DESK)) throw new ForbiddenException();
    const unit = await this.prisma.unit.findFirst({ where: { id: input.unitId, buildingId }, select: { id: true } });
    if (!unit) throw new NotFoundException('واحد پیدا نشد');
    const k = await this.create(buildingId, unit.id, input, userId, 'HELD');
    await this.tellHeld(buildingId, k);
    return this.view(k, false);
  }

  /**
   * Hand a held key over. The code is the proof; five wrong codes lock it, and a handoff past its day needs the unit
   * asked again. Without the code the desk writes why, and the unit hears at once, by text too.
   */
  async give(buildingId: string, id: string, input: { code?: string; givenTo: string; override?: string }, userId: string, roles: Role[]) {
    if (!is(roles, DESK)) throw new ForbiddenException();
    const k = await this.load(buildingId, id);
    if (k.status !== 'HELD') throw new ConflictException('این کلید در لابی نیست');
    const givenTo = input.givenTo?.trim().slice(0, 80);
    if (!givenTo) throw new BadRequestException('بنویسید کلید را به چه کسی می‌دهید');
    const override = input.override?.trim().slice(0, 300) || null;
    const verdict = input.code?.trim() ? checkCode(k, input.code) : null;
    if (verdict === 'WRONG') {
      const t = await this.prisma.keyDeposit.update({ where: { id }, data: { tries: { increment: 1 } } });
      if (t.tries >= MAX_TRIES) {
        await this.inbox.toUnits(buildingId, [k.unit.id], { kind: 'key', refType: 'key', refId: id, link: '/keys', urgent: true, title: 'چند بار کد اشتباه برای کلید شما گفته شد', body: `${k.label} · کد دیگر کار نمی‌کند؛ لابی فقط با هماهنگی شما تحویل می‌دهد.`, sms: `اُرُسی: ${faDigits(MAX_TRIES)} بار کد اشتباه برای کلید واحد ${faDigits(k.unit.number)} در لابی گفته شد. کد قفل شد.` });
      }
      throw new BadRequestException(t.tries >= MAX_TRIES ? 'کد قفل شد؛ فقط با هماهنگی واحد و نوشتن دلیل' : `کد درست نیست (${faDigits(MAX_TRIES - t.tries)} بار دیگر)`);
    }
    if (verdict !== 'GIVE' && (override?.length ?? 0) < 5) {
      throw new BadRequestException(
        verdict === 'LOCKED' ? 'کد قفل شده است؛ با واحد تماس بگیرید و دلیل تحویل را بنویسید'
          : verdict === 'EXPIRED' ? 'مهلت این کلید گذشته؛ با واحد تماس بگیرید و دلیل تحویل را بنویسید'
            : 'کد را بپرسید، یا بنویسید چرا بدون کد تحویل می‌دهید',
      );
    }
    const withCode = verdict === 'GIVE';
    const r = await this.prisma.keyDeposit.updateMany({ where: { id, status: 'HELD' }, data: { status: 'GIVEN', givenAt: new Date(), givenTo, override: withCode ? null : override, handledById: userId } });
    if (r.count !== 1) throw new ConflictException('این کلید همین حالا تحویل شد');
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'key.give', targetType: 'KeyDeposit', targetId: id, payload: { givenTo, withCode, override } });
    await this.inbox.toUnits(buildingId, [k.unit.id], withCode
      ? { kind: 'key', refType: 'key', refId: id, link: '/keys', title: 'کلید تحویل شد', body: `${k.label} · به ${givenTo}` }
      : { kind: 'key', refType: 'key', refId: id, link: '/keys', urgent: true, title: 'کلید شما بدون کد تحویل شد', body: `${k.label} · به ${givenTo} · ${override}`, sms: `اُرُسی: کلید واحد ${faDigits(k.unit.number)} بدون کد به ${givenTo} تحویل شد: ${override}` });
    return { ok: true, withCode };
  }

  // ---------- helpers ----------

  private async create(buildingId: string, unitId: string, input: KeyInput, userId: string, status: 'EXPECTED' | 'HELD') {
    const label = input.label?.trim().slice(0, 80);
    if (!label) throw new BadRequestException('بنویسید کلید چه دری است');
    const forName = input.forName?.trim().slice(0, 80) || null;
    if (input.kind === 'HANDOFF' && !forName) throw new BadRequestException('بنویسید کلید را چه کسی برمی‌دارد');
    const days = input.kind === 'HANDOFF' ? (input.days ?? HANDOFF_DAYS) : null;
    if (days !== null && (!Number.isInteger(days) || days < 1 || days > HANDOFF_MAX_DAYS)) throw new BadRequestException(`مهلت بین ۱ تا ${faDigits(HANDOFF_MAX_DAYS)} روز است`);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:key:' + buildingId}, 0))::text AS locked`;
      if ((await tx.keyDeposit.count({ where: { unitId, status: { in: ['EXPECTED', 'HELD'] } } })) >= KEYS_PER_UNIT) throw new ConflictException(`هر واحد حداکثر ${faDigits(KEYS_PER_UNIT)} کلید در لابی دارد`);
      const last = await tx.keyDeposit.findFirst({ where: { buildingId }, orderBy: { number: 'desc' }, select: { number: true } });
      const row = await tx.keyDeposit.create({
        data: {
          buildingId, unitId, number: (last?.number ?? 0) + 1, kind: input.kind, label, forName: input.kind === 'HANDOFF' ? forName : null,
          forPhone: input.kind === 'HANDOFF' ? input.forPhone?.trim().slice(0, 20) || null : null,
          validUntil: days ? new Date(Date.now() + days * DAY) : null, code: String(randomInt(100000, 1000000)), status, createdById: userId,
          ...(status === 'HELD' ? { slot: input.slot?.trim().slice(0, 20) || null, receivedAt: new Date(), handledById: userId } : {}),
        },
        include,
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: status === 'HELD' ? 'key.dropoff' : 'key.announce', targetType: 'KeyDeposit', targetId: row.id, payload: { unitId, kind: input.kind, label } });
      return row as KeyRow;
    });
  }

  private async tellHeld(buildingId: string, k: KeyRow) {
    const where = k.slot ? ` · جای ${k.slot}` : '';
    await this.inbox.toUnits(buildingId, [k.unit.id], {
      kind: 'key', refType: 'key', refId: k.id, link: '/keys',
      title: 'کلید شما در لابی است', body: `${this.what(k)}${where} · کد تحویل: ${faDigits(k.code)}`,
      sms: `اُرُسی: کلید «${k.label}» واحد ${faDigits(k.unit.number)} در لابی است. کد تحویل: ${faDigits(k.code)}${k.kind === 'HANDOFF' ? ` (برای ${k.forName})` : ''}`,
    });
  }

  private what(k: { kind: KeyKind; label: string; forName: string | null }) {
    return `${k.label} · ${k.kind === 'HANDOFF' ? `برای ${k.forName}` : 'کلید یدک واحد'}`;
  }

  private view(k: KeyRow, withCode: boolean, now = new Date()) {
    return {
      id: k.id, number: k.number, kind: k.kind, label: k.label, forName: k.forName, forPhone: k.forPhone, validUntil: k.validUntil,
      expired: k.kind === 'HANDOFF' && !!k.validUntil && k.validUntil < now && k.status === 'HELD', locked: k.tries >= MAX_TRIES,
      slot: k.slot, status: k.status, receivedAt: k.receivedAt, givenAt: k.givenAt, givenTo: k.givenTo, override: k.override, createdAt: k.createdAt,
      unit: k.unit, by: k.createdBy.displayName, ...(withCode ? { code: k.code } : {}),
    };
  }

  private async load(buildingId: string, id: string) {
    const k = await this.prisma.keyDeposit.findFirst({ where: { id, buildingId }, include });
    if (!k) throw new NotFoundException();
    return k as KeyRow;
  }

  private async unitsOf(buildingId: string, userId: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId, buildingId, unitId: { not: null }, role: { in: RESIDENT } }, select: { unitId: true } });
    return [...new Set(ms.map((m) => m.unitId!))];
  }

  private async residentUnit(buildingId: string, userId: string, unitId?: string) {
    const units = await this.unitsOf(buildingId, userId);
    if (!units.length) throw new ForbiddenException('این کار برای ساکنان واحدهاست');
    if (unitId) {
      if (!units.includes(unitId)) throw new ForbiddenException('این واحد مال شما نیست');
      return unitId;
    }
    if (units.length > 1) throw new BadRequestException('واحد را انتخاب کنید');
    return units[0];
  }
}
