import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import type { Response } from 'express';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import { RequestKind, RequestPriority, RequestScope, RequestStatus, type Role } from '../generated/prisma/enums.js';
import { RequestsService } from './requests.service.js';

class CreateRequestDto {
  @IsEnum(RequestKind) kind!: RequestKind;
  @IsString() @Length(2, 30) category!: string;
  @IsEnum(RequestScope) scope!: RequestScope;
  @IsOptional() @IsString() unitId?: string;
  @IsOptional() @IsString() @Length(2, 80) location?: string;
  @IsString() @Length(3, 120) title!: string;
  @IsOptional() @IsString() @Length(0, 2000) body?: string;
  @IsOptional() @IsEnum(RequestPriority) priority?: RequestPriority;
  @IsOptional() @IsBoolean() entryAllowed?: boolean;
  @IsOptional() @IsString() @Length(0, 120) visitWindow?: string;
  @IsOptional() @IsBoolean() force?: boolean;
}
class MoveDto {
  @IsEnum(RequestStatus) to!: RequestStatus;
  @IsOptional() @IsString() @Length(0, 500) note?: string;
}
class AssignDto {
  @IsOptional() @IsString() assigneeId?: string;
  @IsOptional() @IsString() @Length(2, 80) contractor?: string;
  @IsOptional() @IsString() @Matches(/^[+\d\s۰-۹-]{7,16}$/) contractorPhone?: string;
  @IsOptional() @IsString() @Length(0, 300) note?: string;
}
class PriorityDto {
  @IsEnum(RequestPriority) priority!: RequestPriority;
}
class NoteDto {
  @IsString() @Length(1, 1000) text!: string;
  @IsOptional() @IsBoolean() internal?: boolean;
}
class CloseDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional() @IsString() @Length(0, 500) feedback?: string;
}
class ReopenDto {
  @IsString() @Length(5, 500) reason!: string;
}
class CostDto {
  @IsString() @Matches(/^\d{1,24}$/) costRial!: string;
  @IsOptional() @IsString() expenseId?: string;
}
class PhotoDto {
  @IsIn(['image/jpeg', 'image/png', 'image/webp']) mime!: string;
  // ~600 KB of image is ~800 KB of base64
  @IsString() @Length(8, 820_000) dataBase64!: string;
}
class PlanDto {
  @IsString() @Length(3, 120) title!: string;
  @IsEnum(RequestKind) kind!: RequestKind;
  @IsString() @Length(2, 30) category!: string;
  @IsOptional() @IsString() @Length(2, 80) location?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(366) everyDays!: number;
  @IsDateString() firstDueAt!: string;
  @IsOptional() @IsEnum(RequestPriority) priority?: RequestPriority;
  @IsOptional() @IsString() assigneeId?: string;
  @IsOptional() @IsString() @Length(2, 80) contractor?: string;
}
class PlanActiveDto {
  @IsBoolean() active!: boolean;
}

/** Repairs, cleaning and other care ("رسیدگی"). Any member of the building may read and report; the service decides who sees what. */
@ApiTags('requests')
@Controller('buildings/:buildingId/requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get()
  list(@Param('buildingId') b: string, @Query('state') state: 'open' | 'done' | 'all' | undefined, @Query('mine') mine: string | undefined, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.list(b, u.id, roles, { state: state === 'open' || state === 'done' ? state : 'all', mine: mine === '1' || mine === 'true' });
  }

  @Get('stats')
  @Roles('MANAGER', 'BOARD', 'STAFF', 'TECHNICIAN', 'ACCOUNTANT')
  stats(@Param('buildingId') b: string) {
    return this.requests.stats(b);
  }

  @Get('assignees')
  @Roles('MANAGER', 'BOARD')
  assignees(@Param('buildingId') b: string) {
    return this.requests.assignees(b);
  }

  @Get('plans')
  @Roles('MANAGER', 'BOARD', 'STAFF', 'TECHNICIAN')
  plans(@Param('buildingId') b: string) {
    return this.requests.plans(b);
  }

  @Post('plans')
  @Roles('MANAGER', 'BOARD')
  createPlan(@Param('buildingId') b: string, @Body() dto: PlanDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.createPlan(b, dto, u.id, roles);
  }

  @Patch('plans/:planId')
  @Roles('MANAGER', 'BOARD')
  setPlan(@Param('buildingId') b: string, @Param('planId') planId: string, @Body() dto: PlanActiveDto, @CurrentRoles() roles: Role[]) {
    return this.requests.setPlanActive(b, planId, dto.active, roles);
  }

  @Get(':id')
  get(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.get(b, id, u.id, roles);
  }

  @Post()
  create(@Param('buildingId') b: string, @Body() dto: CreateRequestDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.create(b, dto, u.id, roles);
  }

  @Post(':id/follow')
  follow(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.follow(b, id, u.id, roles);
  }

  @Post(':id/move')
  move(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: MoveDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.move(b, id, dto.to, dto.note, u.id, roles);
  }

  @Post(':id/assign')
  assign(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: AssignDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.assign(b, id, dto, u.id, roles);
  }

  @Post(':id/priority')
  priority(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: PriorityDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.setPriority(b, id, dto.priority, u.id, roles);
  }

  @Post(':id/notes')
  note(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: NoteDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.note(b, id, dto.text, !!dto.internal, u.id, roles);
  }

  @Post(':id/close')
  close(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: CloseDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.close(b, id, dto.rating, dto.feedback, u.id, roles);
  }

  @Post(':id/reopen')
  reopen(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: ReopenDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.reopen(b, id, dto.reason, u.id, roles);
  }

  @Post(':id/cost')
  cost(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: CostDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.setCost(b, id, dto, u.id, roles);
  }

  @Post(':id/photos')
  addPhoto(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: PhotoDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.requests.addPhoto(b, id, dto, u.id, roles);
  }

  @Get(':id/photos/:photoId')
  async photo(@Param('buildingId') b: string, @Param('id') id: string, @Param('photoId') photoId: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[], @Res() res: Response) {
    const p = await this.requests.photo(b, id, photoId, u.id, roles);
    res.setHeader('content-type', p.mime);
    res.setHeader('cache-control', 'private, max-age=86400');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(p.bytes);
  }
}
