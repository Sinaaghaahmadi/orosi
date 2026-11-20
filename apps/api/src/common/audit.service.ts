import { Injectable } from '@nestjs/common';
import { chainHash } from './hash.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Append one hash-chained audit event (global chain). Call inside the same transaction as the change. */
  async record(
    tx: Tx | PrismaService,
    input: {
      buildingId?: string | null;
      actorId?: string | null;
      action: string;
      targetType: string;
      targetId: string;
      payload?: Prisma.InputJsonValue;
    },
  ) {
    const last = await tx.auditEvent.findFirst({ orderBy: { createdAt: 'desc' }, select: { hash: true } });
    const hash = chainHash(last?.hash, {
      buildingId: input.buildingId ?? null,
      actorId: input.actorId ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      payload: input.payload ?? null,
    });
    return tx.auditEvent.create({
      data: {
        buildingId: input.buildingId ?? null,
        actorId: input.actorId ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        payload: input.payload,
        prevHash: last?.hash ?? null,
        hash,
      },
    });
  }
}
