import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DuesController } from './dues.controller.js';
import { DuesService } from './dues.service.js';

@Module({
  imports: [AuthModule],
  controllers: [DuesController],
  providers: [DuesService],
})
export class DuesModule {}
