import { Body, Controller, Get, Param, ParseEnumPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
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

class FileDto {
  @IsString() @Matches(/^(image\/(jpeg|png|webp)|application\/pdf)$/) mime!: string;
  @IsString() @Length(4, 1_000_000) dataBase64!: string;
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

  @Post(':id/evidence/:evidenceId/file')
  @Roles('MANAGER', 'BOARD')
  attach(@Param('buildingId') b: string, @Param('id') id: string, @Param('evidenceId') ev: string, @Body() dto: FileDto, @CurrentUser() user: SessionUser, @CurrentRoles() roles: string[]) {
    return this.expenses.attachFile(b, id, ev, dto, user.id, roles);
  }

  @Get(':id/evidence/:evidenceId/file')
  async file(@Param('buildingId') b: string, @Param('id') id: string, @Param('evidenceId') ev: string, @Res() res: Response) {
    const f = await this.expenses.file(b, id, ev);
    res.setHeader('content-type', f.mime);
    res.setHeader('content-disposition', 'inline');
    res.setHeader('cache-control', 'private, max-age=86400, immutable');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(f.bytes);
  }
}
