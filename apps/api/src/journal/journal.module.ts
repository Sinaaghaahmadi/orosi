import { FinanceController } from './finance.controller.js';
import { Module } from '@nestjs/common';
import { ChargesService } from './charges.service.js';
import { JournalController } from './journal.controller.js';
import { JournalService } from './journal.service.js';

@Module({
  controllers: [JournalController, FinanceController],
  providers: [JournalService, ChargesService],
  exports: [JournalService, ChargesService],
})
export class JournalModule {}
