import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ParkingController } from './parking.controller.js';
import { ParkingService } from './parking.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ParkingController],
  providers: [ParkingService],
})
export class ParkingModule {}
