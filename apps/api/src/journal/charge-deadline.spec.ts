import 'reflect-metadata';
import { expect, it } from 'vitest';
import { ChargesService } from './charges.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { JournalService } from './journal.service.js';

it('rejects impossible Jalali deadlines before any writes', async () => {
  const service = new ChargesService({} as PrismaService, {} as JournalService);
  for (const [month, dueDay] of [[10,31],[11,30],[6,31],[12,32],[1,0]] as const) {
    await expect(service.issueMonthlyCharges('demo', {
      year:1405, month, dueDay, operatingTotalRial:'100', reservePerUnitRial:'0'
    },'test')).rejects.toMatchObject({status:400});
  }
});
