import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsIn, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import type { Response } from 'express';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Public, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { DuesService } from './dues.service.js';

class ReceiptDto {
  @IsIn(['image/jpeg', 'image/png', 'image/webp']) mime!: string;
  // ~600 KB of image is ~800 KB of base64
  @IsString() @Length(4, 820_000) dataBase64!: string;
}
class ReportDto {
  @IsOptional() @IsString() unitId?: string;
  @Matches(/^\d{1,22}$/) amountRial!: string;
  @IsString() @Length(4, 40) bankReference!: string;
  @IsDateString() paidOn!: string;
  @IsOptional() @IsString() @Length(0, 200) memo?: string;
  @IsOptional() @ValidateNested() @Type(() => ReceiptDto) receipt?: ReceiptDto;
}
class RemindDto {
  @IsOptional() @IsArray() @ArrayMaxSize(2000) @IsString({ each: true }) unitIds?: string[];
}
class ClearanceDto {
  @IsOptional() @IsString() unitId?: string;
  @IsOptional() @IsString() @Length(0, 120) purpose?: string;
}

/** «حساب واحد»: payment reports by residents, debt reminders, no-debt certificates. */
@ApiTags('dues')
@Controller()
export class DuesController {
  constructor(private readonly dues: DuesService) {}

  @Post('buildings/:buildingId/dues/report')
  report(@Param('buildingId') b: string, @Body() dto: ReportDto, @CurrentUser() u: SessionUser) {
    return this.dues.report(b, dto, u.id);
  }

  @Get('buildings/:buildingId/dues/mine')
  mine(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.dues.mine(b, u.id);
  }

  @Get('buildings/:buildingId/dues/payments/:id/receipt')
  async receipt(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[], @Res() res: Response) {
    const r = await this.dues.receipt(b, id, u.id, roles);
    res.setHeader('content-type', r.mime);
    res.setHeader('cache-control', 'private, max-age=86400');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(r.bytes);
  }

  @Get('buildings/:buildingId/dues/debtors')
  @Roles('MANAGER', 'ACCOUNTANT', 'BOARD')
  debtors(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.dues.debtors(b, roles);
  }

  @Post('buildings/:buildingId/dues/remind')
  @Roles('MANAGER', 'ACCOUNTANT')
  remind(@Param('buildingId') b: string, @Body() dto: RemindDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.dues.remind(b, dto.unitIds, u.id, roles);
  }

  @Post('buildings/:buildingId/dues/clearance')
  clearance(@Param('buildingId') b: string, @Body() dto: ClearanceDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.dues.issueClearance(b, dto, u.id, roles);
  }

  @Public()
  @Get('vc/:code')
  verify(@Param('code') code: string) {
    return this.dues.verifyClearance(code);
  }
}
