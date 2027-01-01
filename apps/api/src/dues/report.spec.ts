import { expect, it, vi } from 'vitest';
import { financeReport } from './report.js';
import type { PrismaService } from '../prisma/prisma.service.js';

it('keeps posted expenses in the bank balance and lists only pending requests', async () => {
  const groupBy = vi.fn().mockResolvedValue([
    { fund: 'OPERATING', category: 'repair', status: 'PENDING', _sum: { amountRial: 20n } },
  ]);
  const tx = {
    journalLine: { groupBy: vi.fn().mockResolvedValueOnce([
      { fund: 'OPERATING', account: 'bank', _sum: { debitRial: 100n, creditRial: 30n } },
    ]).mockResolvedValueOnce([]) },
    statement: { findMany: async () => [] },
    expense: { groupBy },
  };
  const db = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) } as unknown as PrismaService;
  const report = await financeReport(db, 'building');
  expect(groupBy).toHaveBeenCalledWith(expect.objectContaining({
    where: { buildingId: 'building', status: 'PENDING' },
  }));
  expect(report.commitments).toEqual([
    { fund: 'OPERATING', category: 'repair', status: 'PENDING', amount: '20' },
  ]);
  expect(report.trial[0]).toMatchObject({ account: 'bank', debit: '100', credit: '30' });
});
