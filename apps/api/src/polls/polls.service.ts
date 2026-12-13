import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../common/audit.service.js';
import { faDigits } from '../common/jalali.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PollVoters, PollWeight, Role } from '../generated/prisma/enums.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { cleanOptions, tally, YES_NO } from './policy.js';

const MANAGE: Role[] = ['MANAGER', 'BOARD', 'ADMIN'];
const H = 3600_000;
export type PollAudience = { all: true } | { blocks: string[] } | { units: string[] };
export interface CreatePollInput {
  title: string;
  body?: string;
  options?: string[];
  voters?: PollVoters;
  weight?: PollWeight;
  audience?: PollAudience;
  quorumPct?: number;
  liveResults?: boolean;
  closesAt: string;
}
type PollRow = Prisma.PollGetPayload<{ include: { createdBy: { select: { displayName: true } } } }>;

/** «رأی‌گیری»: a question to the owners or the residents, one final vote per unit, with turnout and quorum. */
@Injectable()
export class PollsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
  ) {}

  async create(buildingId: string, input: CreatePollInput, userId: string, roles: Role[]) {
    if (!roles.some((r) => MANAGE.includes(r))) throw new ForbiddenException('رأی‌گیری را مدیر یا هیئت‌مدیره می‌گذارد');
    const options = input.options?.length ? cleanOptions(input.options) : YES_NO;
    if (!options) throw new BadRequestException('بین ۲ تا ۶ گزینهٔ متفاوت بنویسید');
    const closesAt = new Date(input.closesAt);
    if (Number.isNaN(closesAt.getTime()) || closesAt.getTime() < Date.now() + H || closesAt.getTime() > Date.now() + 60 * 24 * H) throw new BadRequestException('پایان رأی‌گیری باید بین یک ساعت تا ۶۰ روز دیگر باشد');
    const quorumPct = Math.round(input.quorumPct ?? 0);
    if (quorumPct < 0 || quorumPct > 100) throw new BadRequestException('حد نصاب بین ۰ تا ۱۰۰ درصد است');
    const audience = input.audience ?? { all: true };
    const units = await this.unitsFor(buildingId, audience);
    if (!units.length) throw new BadRequestException('واحدی با این انتخاب پیدا نشد');
    const poll = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:poll-number:' + buildingId}, 0))::text AS locked`;
      const last = await tx.poll.findFirst({ where: { buildingId }, orderBy: { number: 'desc' }, select: { number: true } });
      const p = await tx.poll.create({
        data: {
          buildingId, number: (last?.number ?? 0) + 1, title: input.title.trim(), body: input.body?.trim() || null, options, voters: input.voters ?? 'OWNERS',
          weight: input.weight ?? 'UNIT', audience: audience as unknown as Prisma.InputJsonValue, quorumPct, liveResults: !!input.liveResults, closesAt, createdById: userId,
        },
      });
      await this.audit.record(tx, { buildingId, actorId: userId, action: 'poll.create', targetType: 'Poll', targetId: p.id, payload: { units: units.length, voters: p.voters, weight: p.weight, quorumPct } });
      return p;
    });
    const people = await this.votersOf(buildingId, poll.voters, units.map((u) => u.id));
    await this.inbox.toUsers(buildingId, [...new Set([...people.values()].flat())], {
      kind: 'poll', refType: 'poll', refId: poll.id, link: `/polls/${poll.id}`, title: `رأی‌گیری: ${poll.title}`, body: `تا ${this.when(poll.closesAt)} فرصت رأی دادن دارید.`,
    });
    return this.get(buildingId, poll.id, userId, roles);
  }

  async list(buildingId: string, userId: string, roles: Role[]) {
    await this.sweep(buildingId);
    const polls = await this.prisma.poll.findMany({ where: { buildingId }, include: { createdBy: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 50 });
    const out = [];
    for (const p of polls) {
      const v = await this.view(p, userId, roles);
      if (v) out.push(v);
    }
    return out;
  }

  async get(buildingId: string, id: string, userId: string, roles: Role[]) {
    await this.sweep(buildingId);
    const p = await this.prisma.poll.findFirst({ where: { id, buildingId }, include: { createdBy: { select: { displayName: true } } } });
    const v = p ? await this.view(p, userId, roles, true) : null;
    if (!v) throw new NotFoundException('رأی‌گیری پیدا نشد');
    return v;
  }

  async vote(buildingId: string, id: string, input: { choice: number; unitId?: string }, userId: string) {
    const p = await this.prisma.poll.findFirst({ where: { id, buildingId } });
    if (!p) throw new NotFoundException('رأی‌گیری پیدا نشد');
    if (p.closedAt || p.closesAt <= new Date()) throw new ConflictException('این رأی‌گیری بسته شده است');
    if (!Number.isInteger(input.choice) || input.choice < 0 || input.choice >= p.options.length) throw new BadRequestException('گزینه را انتخاب کنید');
    const units = await this.unitsFor(buildingId, p.audience as PollAudience);
    const mine = await this.myUnits(buildingId, p.voters, units.map((u) => u.id), userId);
    if (!mine.length) throw new ForbiddenException(p.voters === 'OWNERS' ? 'در این رأی‌گیری مالکان رأی می‌دهند' : 'این رأی‌گیری برای واحد شما نیست');
    const unitId = input.unitId ?? (mine.length === 1 ? mine[0] : null);
    if (!unitId) throw new BadRequestException('واحد را انتخاب کنید');
    if (!mine.includes(unitId)) throw new ForbiddenException('برای این واحد نمی‌توانید رأی دهید');
    try {
      await this.prisma.$transaction(async (tx) => {
        const v = await tx.pollVote.create({ data: { pollId: id, unitId, voterId: userId, choice: input.choice } });
        await this.audit.record(tx, { buildingId, actorId: userId, action: 'poll.vote', targetType: 'Poll', targetId: id, payload: { vote: v.id, unitId } });
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('برای این واحد قبلاً رأی داده شده است');
      throw e;
    }
    return { ok: true };
  }

  /** The manager ends it early (or it ends on its own at closesAt); everyone who could vote hears the result. */
  async close(buildingId: string, id: string, userId: string, roles: Role[]) {
    if (!roles.some((r) => MANAGE.includes(r))) throw new ForbiddenException('بستن رأی‌گیری با مدیر یا هیئت‌مدیره است');
    const p = await this.prisma.poll.findFirst({ where: { id, buildingId } });
    if (!p) throw new NotFoundException('رأی‌گیری پیدا نشد');
    if (p.closedAt) throw new ConflictException('این رأی‌گیری قبلاً بسته شده است');
    await this.finish(p.id, userId);
    return this.get(buildingId, id, userId, roles);
  }

  /** Nudge the units that have not voted yet. */
  async remind(buildingId: string, id: string, userId: string, roles: Role[]) {
    if (!roles.some((r) => MANAGE.includes(r))) throw new ForbiddenException('یادآوری با مدیر یا هیئت‌مدیره است');
    const p = await this.prisma.poll.findFirst({ where: { id, buildingId }, include: { votes: { select: { unitId: true } } } });
    if (!p) throw new NotFoundException('رأی‌گیری پیدا نشد');
    if (p.closedAt || p.closesAt <= new Date()) throw new ConflictException('این رأی‌گیری بسته شده است');
    const units = (await this.unitsFor(buildingId, p.audience as PollAudience)).map((u) => u.id).filter((u) => !p.votes.some((v) => v.unitId === u));
    const people = await this.votersOf(buildingId, p.voters, units);
    const n = await this.inbox.toUsers(buildingId, [...new Set([...people.values()].flat())], {
      kind: 'poll', urgent: true, refType: 'poll', refId: p.id, link: `/polls/${p.id}`, title: `هنوز رأی نداده‌اید: ${p.title}`, body: `تا ${this.when(p.closesAt)} فرصت دارید.`,
    });
    await this.audit.record(this.prisma, { buildingId, actorId: userId, action: 'poll.remind', targetType: 'Poll', targetId: id, payload: { units: units.length, people: n } });
    return { units: units.length, people: n };
  }

  // ---------- internals ----------

  private async sweep(buildingId: string) {
    const due = await this.prisma.poll.findMany({ where: { buildingId, closedAt: null, closesAt: { lte: new Date() } }, select: { id: true } });
    for (const p of due) await this.finish(p.id, null);
  }

  private async finish(id: string, userId: string | null) {
    const n = await this.prisma.poll.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date(), closedById: userId } });
    if (!n.count) return;
    const p = await this.prisma.poll.findUniqueOrThrow({ where: { id } });
    const t = await this.tallyOf(p);
    await this.audit.record(this.prisma, { buildingId: p.buildingId, actorId: userId, action: 'poll.close', targetType: 'Poll', targetId: id, payload: { turnoutPct: t.turnoutPct, quorumMet: t.quorumMet, leader: t.leader } });
    const units = await this.unitsFor(p.buildingId, p.audience as PollAudience);
    const people = await this.votersOf(p.buildingId, p.voters, units.map((u) => u.id));
    const result = !t.quorumMet ? `به حد نصاب نرسید (مشارکت ${faDigits(t.turnoutPct)}٪)` : t.leader === null ? 'نتیجه مساوی شد' : `نتیجه: «${p.options[t.leader]}» با ${faDigits(t.options[t.leader].pct)}٪`;
    await this.inbox.toUsers(p.buildingId, [...new Set([...[...people.values()].flat(), p.createdById])], { kind: 'poll', refType: 'poll', refId: id, link: `/polls/${id}`, title: `رأی‌گیری بسته شد: ${p.title}`, body: result });
  }

  private async tallyOf(p: { id: string; buildingId: string; options: string[]; audience: unknown; weight: PollWeight; quorumPct: number }) {
    const units = await this.unitsFor(p.buildingId, p.audience as PollAudience);
    const votes = await this.prisma.pollVote.findMany({ where: { pollId: p.id }, select: { choice: true, unitId: true } });
    const area = new Map(units.map((u) => [u.id, Number(u.areaM2)]));
    return tally(p.options.length, votes.map((v) => ({ choice: v.choice, area: area.get(v.unitId) ?? 0 })), units.map((u) => Number(u.areaM2)), p.weight === 'AREA', p.quorumPct);
  }

  private async view(p: PollRow, userId: string, roles: Role[], detail = false) {
    const manager = roles.some((r) => MANAGE.includes(r));
    const units = await this.unitsFor(p.buildingId, p.audience as PollAudience);
    const mine = await this.myUnits(p.buildingId, p.voters, units.map((u) => u.id), userId);
    // staff who are not voters (accountant, lobby) still see building polls, but only managers see the tally before the end
    const staff = roles.some((r) => ['MANAGER', 'BOARD', 'ADMIN', 'ACCOUNTANT'].includes(r));
    if (!mine.length && !staff) return null;
    const votes = await this.prisma.pollVote.findMany({ where: { pollId: p.id }, select: { unitId: true, choice: true, createdAt: true, voterId: true } });
    const open = !p.closedAt && p.closesAt > new Date();
    const myVotes = votes.filter((v) => mine.includes(v.unitId));
    const showResults = manager || !open || (p.liveResults && myVotes.length > 0);
    const t = showResults ? await this.tallyOf(p) : null;
    const unitNo = new Map(units.map((u) => [u.id, u.number]));
    return {
      id: p.id, number: p.number, title: p.title, body: p.body, options: p.options, voters: p.voters, weight: p.weight, audience: p.audience, quorumPct: p.quorumPct, liveResults: p.liveResults,
      closesAt: p.closesAt, closedAt: p.closedAt, createdAt: p.createdAt, by: p.createdBy.displayName, open,
      eligibleUnits: units.length, votedUnits: votes.length,
      mine: mine.map((u) => ({ unitId: u, number: unitNo.get(u) ?? '', choice: myVotes.find((v) => v.unitId === u)?.choice ?? null })),
      tally: t,
      can: { vote: open && mine.some((u) => !myVotes.some((v) => v.unitId === u)), manage: manager && open },
      // turnout by unit for the manager: who voted, never what
      ...(detail && manager ? { waiting: units.filter((u) => !votes.some((v) => v.unitId === u.id)).map((u) => u.number) } : {}),
    };
  }

  private async unitsFor(buildingId: string, a: PollAudience) {
    const where: Prisma.UnitWhereInput =
      'blocks' in a && Array.isArray(a.blocks) && a.blocks.length ? { buildingId, block: { in: a.blocks } }
        : 'units' in a && Array.isArray(a.units) && a.units.length ? { buildingId, id: { in: a.units } }
          : { buildingId };
    return this.prisma.unit.findMany({ where, select: { id: true, number: true, areaM2: true }, orderBy: { number: 'asc' } });
  }

  /** unitId → who votes for it */
  private async votersOf(buildingId: string, voters: PollVoters, unitIds: string[]) {
    if (voters === 'RESIDENTS') return this.inbox.occupants(buildingId, unitIds);
    const ms = await this.prisma.membership.findMany({ where: { buildingId, unitId: { in: unitIds }, role: { in: ['OWNER', 'PROXY'] } }, select: { unitId: true, userId: true } });
    const out = new Map<string, string[]>();
    for (const u of unitIds) out.set(u, ms.filter((m) => m.unitId === u).map((m) => m.userId));
    return out;
  }

  private async myUnits(buildingId: string, voters: PollVoters, unitIds: string[], userId: string) {
    const m = await this.votersOf(buildingId, voters, unitIds);
    return [...m.entries()].filter(([, users]) => users.includes(userId)).map(([u]) => u);
  }

  private when(t: Date) {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(t);
  }
}
