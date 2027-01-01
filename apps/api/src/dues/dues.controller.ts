import {financeReport} from './report.js';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { compareRows, type BankRow } from './reconcile.js';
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
  @IsOptional() @IsString() @Length(1, 128) statementId?: string;
  @IsOptional() @Matches(/^\d{1,22}$/) expectedOutstandingRial?: string;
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
  constructor(private readonly dues: DuesService,private readonly db:PrismaService) {}
  @Get('buildings/:buildingId/dues/finance')
  @Roles('MANAGER','ACCOUNTANT','BOARD')
  finance(@Param('buildingId') buildingId:string){
    if(process.env.VERCEL_ENV!=='preview'&&process.env.CI!=='true'&&process.env.FINANCE_V2!=='true')throw new NotFoundException();
    return financeReport(this.db,buildingId)
  }
  @Post('buildings/:buildingId/dues/compare')
  @Roles('MANAGER','ACCOUNTANT')
  async compare(@Param('buildingId') buildingId:string,@Body() dto:{rows:BankRow[]}){
    if(process.env.VERCEL_ENV!=='preview'&&process.env.CI!=='true'&&process.env.FINANCE_V2!=='true')throw new NotFoundException();
    if(!Array.isArray(dto?.rows)||!dto.rows.length||dto.rows.length>1000||dto.rows.some(r=>typeof r?.reference!=='string'||r.reference.length>80||typeof r.rial!=='string'||!/^([1-9][0-9]{0,23})$/.test(r.rial)))throw new BadRequestException('فایل باید حداکثر ۱۰۰۰ ردیف با مبلغ صحیح مثبت به ریال داشته باشد');
    const rows=dto.rows.map(r=>({reference:r.reference.trim(),rial:r.rial}));
    const matches=await this.db.payment.findMany({where:{buildingId,bankReference:{in:rows.map(r=>r.reference)}},select:{id:true,bankReference:true,amountRial:true,status:true,entry:{select:{reversedBy:{select:{id:true}}}}}});
    return compareRows(rows,matches);
  }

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
