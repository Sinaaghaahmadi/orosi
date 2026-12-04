import type { Prisma } from '../generated/prisma/client.js';

/**
 * Serialize ledger writes for one building inside the current transaction.
 * Every path that reads "the last entry" or a period's status and then writes on that basis
 * (posting an entry, issuing charges, closing a month) takes this lock first, so two requests
 * can never interleave: no forked hash chain, no entry slipping into a period while it closes,
 * no duplicate charge run. Released automatically at commit or rollback.
 */
export async function lockBuildingLedger(tx: Prisma.TransactionClient, buildingId: string): Promise<void> {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'orosi:ledger:' + buildingId}, 0))::text AS locked`;
}
