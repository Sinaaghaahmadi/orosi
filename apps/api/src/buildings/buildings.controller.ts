import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { BuildingsService } from './buildings.service.js';

class CreateBuildingDto {
  @IsString() @Matches(/^[a-z0-9-]{3,40}$/) slug!: string;
  @IsString() @Length(2, 80) name!: string;
  @IsOptional() @IsString() @Length(2, 80) nameEn?: string;
  @IsOptional() @IsString() @Length(2, 80) bankName?: string;
  @IsOptional() @IsString() @Length(4, 40) ibanMasked?: string;
}

class UnitDto {
  @IsString() @Length(1, 10) number!: string;
  @Type(() => Number) @IsInt() @Min(-5) floor!: number;
  @IsString() @Matches(/^\d{1,6}(\.\d{1,2})?$/) areaM2!: string;
}

class ResidentCountDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(1000) residentCount!: number;
}

class ImportUnitsDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => UnitDto) units!: UnitDto[];
}

class InviteDto {
  @IsString() @Matches(/^[+\d\s۰-۹-]{10,16}$/) phone!: string;
  @IsEnum(Role) role!: Role;
  @IsOptional() @IsString() unitId?: string;
}

@ApiTags('buildings')
@Controller('buildings')
export class BuildingsController {
  constructor(private readonly buildings: BuildingsService) {}

  @Get()
  mine(@CurrentUser() user: SessionUser) {
    return this.buildings.mine(user.id);
  }

  @Post()
  @Roles('ADMIN')
  create(@Body() dto: CreateBuildingDto, @CurrentUser() user: SessionUser) {
    return this.buildings.create(dto, user.id);
  }

  @Get(':buildingId')
  summary(@Param('buildingId') buildingId: string, @CurrentUser() user: SessionUser) {
    return this.buildings.summary(buildingId, user.id);
  }

  @Get(':buildingId/units')
  @Roles('MANAGER', 'ACCOUNTANT', 'BOARD')
  units(@Param('buildingId') buildingId: string) {
    return this.buildings.units(buildingId);
  }

  @Get(':buildingId/lights')
  @Roles('MANAGER', 'ACCOUNTANT', 'BOARD')
  lights(@Param('buildingId') buildingId: string) {
    return this.buildings.lights(buildingId);
  }

  @Post(':buildingId/units')
  @Roles('MANAGER', 'ADMIN')
  importUnits(@Param('buildingId') buildingId: string, @Body() dto: ImportUnitsDto, @CurrentUser() user: SessionUser) {
    return this.buildings.addUnits(buildingId, dto.units, user.id);
  }

  @Post(':buildingId/units/:unitId/residents')
  @Roles('MANAGER', 'ADMIN')
  setResidentCount(@Param('buildingId') buildingId: string, @Param('unitId') unitId: string, @Body() dto: ResidentCountDto, @CurrentUser() user: SessionUser) {
    return this.buildings.setResidentCount(buildingId, unitId, dto.residentCount, user.id);
  }

  @Post(':buildingId/invites')
  @Roles('MANAGER', 'ADMIN')
  invite(@Param('buildingId') buildingId: string, @Body() dto: InviteDto, @CurrentUser() user: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.buildings.invite(buildingId, dto, user.id, roles);
  }
}
