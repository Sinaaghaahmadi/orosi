import { Body, Controller, Get, Param, Patch, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import type { Response } from 'express';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { ContractsService } from './contracts.service.js';
import { CATEGORIES, CYCLES } from './policy.js';

class DocDto {
  @IsIn(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']) mime!: string;
  // ~700 KB of file is ~950 KB of base64
  @IsString() @Length(4, 960_000) dataBase64!: string;
}
class ContractDto {
  @IsOptional() @IsIn(['SERVICE', 'INSURANCE', 'LICENSE']) kind?: 'SERVICE' | 'INSURANCE' | 'LICENSE';
  @IsOptional() @IsIn([...CATEGORIES]) category?: string;
  @IsOptional() @IsString() @Length(3, 120) title?: string;
  @IsOptional() @IsString() @Length(0, 120) vendor?: string | null;
  @IsOptional() @IsString() @Length(0, 24) vendorPhone?: string | null;
  @IsOptional() @IsDateString() startsOn?: string | null;
  @IsOptional() @IsDateString() endsOn?: string;
  @IsOptional() @Matches(/^\d{0,22}$/) amountRial?: string | null;
  @IsOptional() @IsIn([...CYCLES, '']) cycle?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(180) noticeDays?: number;
  @IsOptional() @IsString() @Length(0, 1000) note?: string | null;
  @IsOptional() @ValidateNested() @Type(() => DocDto) doc?: DocDto | null;
}
class EndDto {
  @IsString() @Length(3, 300) reason!: string;
}

/** «قراردادها»: contracts, policies and permits with an end date. */
@ApiTags('contracts')
@Controller('buildings/:buildingId/contracts')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get()
  list(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.contracts.list(b, roles);
  }

  @Get('summary')
  @Roles('MANAGER', 'ACCOUNTANT', 'BOARD')
  summary(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.contracts.summary(b, roles);
  }

  @Post()
  @Roles('MANAGER')
  create(@Param('buildingId') b: string, @Body() dto: ContractDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.contracts.create(b, dto, u.id, roles);
  }

  @Get(':id')
  get(@Param('buildingId') b: string, @Param('id') id: string, @CurrentRoles() roles: Role[]) {
    return this.contracts.get(b, id, roles);
  }

  @Get(':id/doc')
  @Roles('MANAGER', 'ACCOUNTANT', 'BOARD')
  async doc(@Param('buildingId') b: string, @Param('id') id: string, @CurrentRoles() roles: Role[], @Res() res: Response) {
    const d = await this.contracts.doc(b, id, roles);
    res.setHeader('content-type', d.mime);
    res.setHeader('cache-control', 'private, max-age=86400');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(d.bytes);
  }

  @Patch(':id')
  @Roles('MANAGER')
  update(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: ContractDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.contracts.update(b, id, dto, u.id, roles);
  }

  @Post(':id/renew')
  @Roles('MANAGER')
  renew(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: ContractDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.contracts.renew(b, id, dto, u.id, roles);
  }

  @Post(':id/end')
  @Roles('MANAGER')
  end(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: EndDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.contracts.end(b, id, dto.reason, u.id, roles);
  }
}
