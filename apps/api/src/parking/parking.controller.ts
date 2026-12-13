import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { ParkingService } from './parking.service.js';

class VehicleDto {
  @IsOptional() @IsString() unitId?: string;
  @IsString() @Length(6, 40) plate!: string;
  @IsOptional() @IsString() @Length(0, 60) label?: string;
}
class HoldDto {
  @IsOptional() @IsString() unitId?: string;
  @IsOptional() @IsString() spotId?: string;
  @IsDateString() startsAt!: string;
  @IsInt() @Min(1) @Max(24) hours!: number;
  @IsOptional() @IsString() @Length(0, 80) guestName?: string;
  @IsOptional() @IsString() @Length(0, 40) plate?: string;
}
class AlertDto {
  @IsString() @Length(6, 40) plate!: string;
  @IsOptional() @IsString() @Length(0, 140) note?: string;
}
class SpotsDto {
  @IsArray() @ArrayMaxSize(300) @IsString({ each: true }) codes!: string[];
  @IsIn(['UNIT', 'GUEST']) kind!: 'UNIT' | 'GUEST';
  @IsOptional() @IsString() @Length(0, 30) level?: string;
}
class SpotDto {
  @IsOptional() @IsString() unitId?: string | null;
  @IsOptional() @IsIn(['UNIT', 'GUEST']) kind?: 'UNIT' | 'GUEST';
  @IsOptional() @IsString() @Length(0, 120) note?: string | null;
  @IsOptional() @IsBoolean() active?: boolean;
}

/** «پارکینگ»: spaces, cars, guest spaces and «your car is blocking». */
@ApiTags('parking')
@Controller('buildings/:buildingId/parking')
export class ParkingController {
  constructor(private readonly parking: ParkingService) {}

  @Get('mine')
  mine(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.parking.mine(b, u.id);
  }

  @Post('vehicles')
  addVehicle(@Param('buildingId') b: string, @Body() dto: VehicleDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.parking.addVehicle(b, dto, u.id, roles);
  }

  @Delete('vehicles/:id')
  removeVehicle(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.parking.removeVehicle(b, id, u.id, roles);
  }

  @Get('guest')
  guest(@Param('buildingId') b: string, @Query('day') day: string, @CurrentRoles() roles: Role[]) {
    return this.parking.guestDay(b, day, roles);
  }

  @Post('holds')
  hold(@Param('buildingId') b: string, @Body() dto: HoldDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.parking.hold(b, dto, u.id, roles);
  }

  @Post('holds/:id/cancel')
  cancel(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.parking.cancelHold(b, id, u.id, roles);
  }

  @Post('alerts')
  alert(@Param('buildingId') b: string, @Body() dto: AlertDto, @CurrentUser() u: SessionUser) {
    return this.parking.alert(b, dto, u.id);
  }

  @Post('alerts/:id/coming')
  coming(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser) {
    return this.parking.answerAlert(b, id, u.id);
  }

  @Get('lookup')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  lookup(@Param('buildingId') b: string, @Query('plate') plate: string, @CurrentRoles() roles: Role[]) {
    return this.parking.lookup(b, plate ?? '', roles);
  }

  @Get('spots')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  spots(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.parking.spots(b, roles);
  }

  @Post('spots')
  @Roles('MANAGER')
  addSpots(@Param('buildingId') b: string, @Body() dto: SpotsDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.parking.addSpots(b, dto, u.id, roles);
  }

  @Patch('spots/:id')
  @Roles('MANAGER')
  updateSpot(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: SpotDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.parking.updateSpot(b, id, dto, u.id, roles);
  }
}
