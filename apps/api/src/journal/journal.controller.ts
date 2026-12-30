import { Body, Controller, Get, Param, ParseEnumPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { methods } from './allocation.js';
import { ArrayMaxSize, IsArray, ValidateNested, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import { PaymentStatus, type Role } from '../generated/prisma/enums.js';
import type { SessionUser } from '../auth/auth.service.js';
import { ChargesService } from './charges.service.js';
import { JournalService } from './journal.service.js';

class ShareDto {
  @IsString() @Length(1,100) unitId!: string;
  @IsOptional() @IsInt() @Min(0) @Max(10000) count?:number;
  @IsOptional() @IsInt() @Min(0) @Max(100) owner?:number;
  @IsOptional() @IsInt() @Min(0) @Max(100) reserveOwner?:number;
}
class IssueChargesDto {
  @IsOptional() @IsIn([...methods]) method?: typeof methods[number];
  @IsOptional() @IsInt() @Min(1) @Max(99) areaPercent?:number;
  @IsOptional() @IsString() @Length(64,64) previewId?:string;
  @IsOptional() @IsArray() @ArrayMaxSize(5000) @ValidateNested({each:true}) @Type(()=>ShareDto) shares?:ShareDto[];
  @Type(() => Number) @IsInt() @Min(1300) @Max(1500) year!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(12) month!: number;
  /** total operating charge for the whole building this month, integer rials as a string */
  @IsString() @Matches(/^\d{1,24}$/) operatingTotalRial!: string;
  /** reserve contribution per unit (equal), integer rials as a string */
  @IsString() @Matches(/^\d{1,24}$/) reservePerUnitRial!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(31) dueDay!: number;
}

class RecordPaymentDto {
  @IsString() unitId!: string;
  @IsString() @Matches(/^\d{1,24}$/) amountRial!: string;
  @IsString() @Length(2, 80) bankReference!: string;
  @IsOptional() @IsString() @Length(0, 200) memo?: string;
}

class RejectPaymentDto {
  @IsString() @Length(10, 500) reason!: string;
}

class ReverseDto {
  @IsString() periodId!: string;
  @IsString() @Length(10, 500) reason!: string;
}

@ApiTags('journal')
@Controller('buildings/:buildingId')
export class JournalController {
  constructor(
    private readonly journal: JournalService,
    private readonly charges: ChargesService,
  ) {}

  @Get('ledger')
  async ledger(
    @Param('buildingId') buildingId: string,
    @CurrentUser() user: SessionUser,
    @Query('periodId') periodId?: string,
    @Query('audience') audience?: string,
  ) {
    const staff = await this.charges.isStaff(user.id, buildingId);
    const ownUnits = staff ? [] : await this.charges.ownUnitIds(user.id, buildingId);
    return this.journal.ledger(buildingId, {
      periodId,
      audience: staff && audience !== 'owner' ? 'staff' : 'owner',
      unitIds: ownUnits,
    });
  }

  @Get('funds')
  funds(@Param('buildingId') buildingId: string) {
    return this.journal.fundBalances(buildingId);
  }

  @Get('charges/checklist')
  @Roles('MANAGER','ACCOUNTANT','BOARD')
  checklist(@Param('buildingId') id:string){return this.charges.checklist(id);}

  @Get('charges/units')
  @Roles('MANAGER')
  chargeUnits(@Param('buildingId') id:string) { return this.charges.chargeUnits(id); }

  @Post('charges/preview')
  @Roles('MANAGER')
  preview(@Param('buildingId') id:string,@Body() dto:IssueChargesDto) { return this.charges.preview(id,dto); }

  @Post('charges')
  @Roles('MANAGER')
  issueCharges(@Param('buildingId') buildingId: string, @Body() dto: IssueChargesDto, @CurrentUser() user: SessionUser) {
    return this.charges.issueMonthlyCharges(buildingId, dto, user.id);
  }

  @Post('payments')
  @Roles('ACCOUNTANT', 'MANAGER')
  recordPayment(@Param('buildingId') buildingId: string, @Body() dto: RecordPaymentDto, @CurrentUser() user: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.charges.recordPayment(buildingId, dto, user.id, roles);
  }

  @Get('payments')
  @Roles('ACCOUNTANT', 'MANAGER')
  listPayments(@Param('buildingId') buildingId: string, @Query('status', new ParseEnumPipe(PaymentStatus, { optional: true })) status?: PaymentStatus) {
    return this.charges.listPayments(buildingId, status);
  }

  @Post('payments/:paymentId/confirm')
  @Roles('ACCOUNTANT')
  confirmPayment(@Param('buildingId') buildingId: string, @Param('paymentId') paymentId: string, @CurrentUser() user: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.charges.confirmPayment(buildingId, paymentId, user.id, roles);
  }

  @Post('payments/:paymentId/reject')
  @Roles('ACCOUNTANT')
  rejectPayment(@Param('buildingId') buildingId: string, @Param('paymentId') paymentId: string, @Body() dto: RejectPaymentDto, @CurrentUser() user: SessionUser) {
    return this.charges.rejectPayment(buildingId, paymentId, user.id, dto.reason);
  }

  @Post('entries/:entryId/reverse')
  @Roles('ACCOUNTANT')
  reverse(@Param('buildingId') buildingId: string, @Param('entryId') entryId: string, @Body() dto: ReverseDto, @CurrentUser() user: SessionUser) {
    return this.journal.reverse(buildingId, entryId, dto.periodId, dto.reason, user.id);
  }
}

export { IssueChargesDto, RecordPaymentDto };
export type Audience = 'owner' | 'staff';
export const AUDIENCES = ['owner', 'staff'] as const;
export class AudienceDto {
  @IsOptional() @IsIn(AUDIENCES) audience?: Audience;
}
