import { Body, Controller, Get, Param, ParseEnumPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import { EvidenceKind, ExpenseStatus, Fund } from '../generated/prisma/enums.js';
import { ExpensesService } from './expenses.service.js';

class EvidenceDto {
  @IsEnum(EvidenceKind) kind!: EvidenceKind;
  @IsString() @Length(3, 200) fileKey!: string;
  @IsString() @Matches(/^[a-f0-9]{64}$/) sha256!: string;
}

class CreateExpenseDto {
  @IsString() @Length(2, 120) title!: string;
  @IsOptional() @IsString() @Length(2, 120) vendor?: string;
  @IsString() @Matches(/^[a-z][a-z0-9-]{1,30}$/) category!: string;
  @IsEnum(Fund) fund!: Fund;
  @IsString() @Matches(/^\d{1,24}$/) amountRial!: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => EvidenceDto) evidence!: EvidenceDto[];
}

class DecideDto {
  @IsOptional() @IsString() @Length(0, 500) reason?: string;
}

@ApiTags('expenses')
@Controller('buildings/:buildingId/expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  list(@Param('buildingId') buildingId: string, @Query('status', new ParseEnumPipe(ExpenseStatus, { optional: true })) status?: ExpenseStatus) {
    return this.expenses.list(buildingId, status);
  }

  @Get(':id')
  get(@Param('buildingId') buildingId: string, @Param('id') id: string) {
    return this.expenses.get(buildingId, id);
  }

  @Post()
  @Roles('MANAGER', 'BOARD')
  create(@Param('buildingId') buildingId: string, @Body() dto: CreateExpenseDto, @CurrentUser() user: SessionUser) {
    return this.expenses.create(buildingId, dto, user.id);
  }

  @Post(':id/approve')
  @Roles('MANAGER', 'BOARD')
  approve(@Param('buildingId') buildingId: string, @Param('id') id: string, @CurrentUser() user: SessionUser, @CurrentRoles() roles: string[]) {
    return this.expenses.decide(buildingId, id, user.id, roles, 'APPROVED');
  }

  @Post(':id/reject')
  @Roles('MANAGER', 'BOARD')
  reject(@Param('buildingId') buildingId: string, @Param('id') id: string, @Body() dto: DecideDto, @CurrentUser() user: SessionUser, @CurrentRoles() roles: string[]) {
    return this.expenses.decide(buildingId, id, user.id, roles, 'REJECTED', dto.reason);
  }
}
