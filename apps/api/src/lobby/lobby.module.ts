import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LobbyController } from './lobby.controller.js';
import { LobbyService } from './lobby.service.js';

@Module({
  imports: [AuthModule],
  controllers: [LobbyController],
  providers: [LobbyService],
  exports: [LobbyService],
})
export class LobbyModule {}
