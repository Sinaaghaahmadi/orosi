import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { RenovationService } from './renovation.service.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HM = /^\d{2}:\d{2}$/;

class PermitDto {
  @IsOptional() @IsString() unitId?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @IsString({ each: true }) scope!: string[];
  @IsString() @Length(10, 1000) description!: string;
  @IsOptional() @IsString() @Length(0, 80) contractor?: string;
  @IsOptional() @IsString() @Length(0, 20) contractorPhone?: string;
  @IsOptional() @IsInt() @Min(1) @Max(50) crew?: number;
  @Matches(YMD) startsOn!: string;
  @Matches(YMD) endsOn!: string;
  @IsOptional() @Matches(HM) hoursFrom?: string;
  @IsOptional() @Matches(HM) hoursTo?: string;
}
class DecideDto {
  @IsBoolean() approve!: boolean;
  @IsOptional() @IsString() @Length(0, 1000) conditions?: string;
  @IsOptional() @IsString() @Length(0, 500) reason?: string;
  @IsOptional() @Matches(YMD) endsOn?: string;
  @IsOptional() @Matches(HM) hoursFrom?: string;
  @IsOptional() @Matches(HM) hoursTo?: string;
}

/** «مجوز بازسازی» */
@ApiTags('renovation')
@Controller('buildings/:buildingId/renovations')
export class RenovationController {
  constructor(private readonly permits: RenovationService) {}

  @Get('mine')
  mine(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.permits.mine(b, u.id);
  }

  @Post()
  create(@Param('buildingId') b: string, @Body() dto: PermitDto, @CurrentUser() u: SessionUser) {
    return this.permits.create(b, dto, u.id);
  }

  @Get()
  @Roles('MANAGER', 'BOARD', 'LOBBY', 'STAFF')
  list(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.permits.list(b, roles);
  }

  @Get(':id')
  get(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.permits.get(b, id, u.id, roles);
  }

  @Post(':id/decide')
  @Roles('MANAGER', 'BOARD')
  decide(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: DecideDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.permits.decide(b, id, dto, u.id, roles);
  }

  @Post(':id/cancel')
  cancel(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.permits.cancel(b, id, u.id, roles);
  }

  @Post(':id/done')
  done(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.permits.done(b, id, u.id, roles);
  }
}
