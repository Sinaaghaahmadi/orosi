import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { InboxController } from './inbox.controller.js';
import { InboxService } from './inbox.service.js';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [InboxController],
  providers: [InboxService],
  exports: [InboxService],
})
export class InboxModule {}
