import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import { BookingMode, FacilityKind, type Role } from '../generated/prisma/enums.js';
import { BookingService } from './booking.service.js';

class FacilityDto {
  @IsString() @Length(2, 60) name!: string;
  @IsEnum(FacilityKind) kind!: FacilityKind;
  @IsEnum(BookingMode) mode!: BookingMode;
  @Type(() => Number) @IsInt() @Min(1) @Max(500) capacity!: number;
  @Type(() => Number) @IsInt() @Min(15) @Max(720) slotMinutes!: number;
  @IsArray() @ArrayMaxSize(50) hours!: unknown[];
  @IsOptional() @Type(() => Number) @IsInt() advanceDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() cancelHours?: number;
  @IsOptional() @Type(() => Number) @IsInt() weeklyCap?: number;
  @IsOptional() @Type(() => Number) @IsInt() maxGuests?: number;
  @IsOptional() @IsString() @Matches(/^\d{1,24}$/) feeRial?: string;
  @IsOptional() @IsString() @Matches(/^\d{1,24}$/) depositRial?: string;
  @IsOptional() @IsBoolean() needsApproval?: boolean;
  @IsOptional() @IsBoolean() debtGate?: boolean;
  @IsOptional() @IsBoolean() checkIn?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() strikeLimit?: number;
  @IsOptional() @IsString() @Length(0, 4000) rules?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}
class FacilityPatchDto {
  @IsOptional() @IsString() @Length(2, 60) name?: string;
  @IsOptional() @IsEnum(FacilityKind) kind?: FacilityKind;
  @IsOptional() @IsEnum(BookingMode) mode?: BookingMode;
  @IsOptional() @Type(() => Number) @IsInt() capacity?: number;
  @IsOptional() @Type(() => Number) @IsInt() slotMinutes?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(50) hours?: unknown[];
  @IsOptional() @Type(() => Number) @IsInt() advanceDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() cancelHours?: number;
  @IsOptional() @Type(() => Number) @IsInt() weeklyCap?: number;
  @IsOptional() @Type(() => Number) @IsInt() maxGuests?: number;
  @IsOptional() @IsString() @Matches(/^\d{1,24}$/) feeRial?: string;
  @IsOptional() @IsString() @Matches(/^\d{1,24}$/) depositRial?: string;
  @IsOptional() @IsBoolean() needsApproval?: boolean;
  @IsOptional() @IsBoolean() debtGate?: boolean;
  @IsOptional() @IsBoolean() checkIn?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() strikeLimit?: number;
  @IsOptional() @IsString() @Length(0, 4000) rules?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}
class ClosureDto {
  @IsDateString() startAt!: string;
  @IsDateString() endAt!: string;
  @IsString() @Length(3, 200) reason!: string;
}
class BookDto {
  @IsDateString() startAt!: string;
  @IsOptional() @IsString() unitId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) people?: number;
  @IsOptional() @Type(() => Number) @IsInt() acceptRules?: number;
  @IsOptional() @IsBoolean() waitlist?: boolean;
  @IsOptional() @IsString() @Length(0, 300) note?: string;
}
class ReasonDto {
  @IsOptional() @IsString() @Length(0, 300) reason?: string;
}
class DecideDto {
  @IsBoolean() approve!: boolean;
  @IsOptional() @IsString() @Length(0, 300) reason?: string;
}
class AttendDto {
  @IsBoolean() present!: boolean;
}
class InspectDto {
  @IsBoolean() ok!: boolean;
  @IsOptional() @IsString() @Length(0, 500) note?: string;
}

/** «تالار»: shared spaces and their bookings. Any member reads; residents book for their unit; the desk runs the day. */
@ApiTags('booking')
@Controller('buildings/:buildingId')
export class BookingController {
  constructor(private readonly booking: BookingService) {}

  @Get('facilities')
  facilities(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.booking.facilities(b, roles);
  }

  @Post('facilities')
  @Roles('MANAGER', 'BOARD')
  createFacility(@Param('buildingId') b: string, @Body() dto: FacilityDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.createFacility(b, dto, u.id, roles);
  }

  @Get('facilities/:id')
  facility(@Param('buildingId') b: string, @Param('id') id: string, @CurrentRoles() roles: Role[]) {
    return this.booking.facility(b, id, roles);
  }

  @Patch('facilities/:id')
  @Roles('MANAGER', 'BOARD')
  updateFacility(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: FacilityPatchDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.updateFacility(b, id, dto, u.id, roles);
  }

  @Get('facilities/:id/day')
  day(@Param('buildingId') b: string, @Param('id') id: string, @Query('date') date: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.day(b, id, date ?? '', u.id, roles);
  }

  @Post('facilities/:id/closures')
  @Roles('MANAGER', 'BOARD')
  close(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: ClosureDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.addClosure(b, id, dto, u.id, roles);
  }

  @Delete('facilities/:id/closures/:closureId')
  @Roles('MANAGER', 'BOARD')
  reopen(@Param('buildingId') b: string, @Param('id') id: string, @Param('closureId') c: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.removeClosure(b, id, c, u.id, roles);
  }

  @Post('facilities/:id/bookings')
  book(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: BookDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.book(b, id, dto, u.id, roles);
  }

  @Get('bookings/mine')
  mine(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.booking.mine(b, u.id);
  }

  @Get('bookings/desk')
  @Roles('MANAGER', 'BOARD', 'STAFF', 'LOBBY')
  desk(@Param('buildingId') b: string, @Query('date') date: string | undefined, @CurrentRoles() roles: Role[]) {
    return this.booking.desk(b, roles, date);
  }

  @Get('bookings/:id')
  get(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.get(b, id, u.id, roles);
  }

  @Post('bookings/:id/cancel')
  cancel(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: ReasonDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.cancel(b, id, dto.reason, u.id, roles);
  }

  @Post('bookings/:id/decide')
  @Roles('MANAGER', 'BOARD')
  decide(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: DecideDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.decide(b, id, dto.approve, dto.reason, u.id, roles);
  }

  @Post('bookings/:id/attend')
  @Roles('MANAGER', 'BOARD', 'STAFF', 'LOBBY')
  attend(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: AttendDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.attend(b, id, dto.present, u.id, roles);
  }

  @Post('bookings/:id/inspect')
  @Roles('MANAGER', 'BOARD', 'STAFF', 'LOBBY')
  inspect(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: InspectDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.booking.inspect(b, id, dto.ok, dto.note, u.id, roles);
  }
}
