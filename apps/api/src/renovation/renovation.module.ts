import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { RenovationController } from './renovation.controller.js';
import { RenovationService } from './renovation.service.js';

@Module({
  imports: [AuthModule],
  controllers: [RenovationController],
  providers: [RenovationService],
})
export class RenovationModule {}
