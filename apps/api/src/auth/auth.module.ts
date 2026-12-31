import {ChangeDesk,Changes} from './changes.controller.js';
import {LeadsController} from './leads.controller.js';
import { MemberServices, Operations, Intake } from './services.controller.js';
import { LoginController, PlatformController, PlatformGuard, DeviceController } from './platform.controller.js';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { SmsService } from './sms.service.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: process.env.JWT_SECRET ?? 'dev-only-secret',
        signOptions: { expiresIn: Number(process.env.JWT_TTL_DAYS ?? 30) * 24 * 60 * 60 },
      }),
    }),
  ],
  controllers: [ChangeDesk, Changes, LeadsController, MemberServices, Operations, Intake, AuthController, LoginController, PlatformController, DeviceController],
  providers: [PlatformGuard, AuthService, SmsService],
  exports: [AuthService, JwtModule, SmsService],
})
export class AuthModule {}
