import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { type PollAudience, PollsService } from './polls.service.js';

class PollDto {
  @IsString() @Length(5, 160) title!: string;
  @IsOptional() @IsString() @Length(0, 3000) body?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @IsString({ each: true }) options?: string[];
  @IsOptional() @IsIn(['OWNERS', 'RESIDENTS']) voters?: 'OWNERS' | 'RESIDENTS';
  @IsOptional() @IsIn(['UNIT', 'AREA']) weight?: 'UNIT' | 'AREA';
  @IsOptional() @IsObject() audience?: PollAudience;
  @IsOptional() @IsInt() @Min(0) @Max(100) quorumPct?: number;
  @IsOptional() @IsBoolean() liveResults?: boolean;
  @IsDateString() closesAt!: string;
}
class VoteDto {
  @IsInt() @Min(0) @Max(5) choice!: number;
  @IsOptional() @IsString() unitId?: string;
}

/** «رأی‌گیری»: questions to the owners or residents of a building. */
@ApiTags('polls')
@Controller('buildings/:buildingId/polls')
export class PollsController {
  constructor(private readonly polls: PollsService) {}

  @Get()
  list(@Param('buildingId') b: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.polls.list(b, u.id, roles);
  }

  @Post()
  @Roles('MANAGER', 'BOARD')
  create(@Param('buildingId') b: string, @Body() dto: PollDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.polls.create(b, dto, u.id, roles);
  }

  @Get(':id')
  get(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.polls.get(b, id, u.id, roles);
  }

  @Post(':id/vote')
  vote(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: VoteDto, @CurrentUser() u: SessionUser) {
    return this.polls.vote(b, id, dto, u.id);
  }

  @Post(':id/close')
  @Roles('MANAGER', 'BOARD')
  close(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.polls.close(b, id, u.id, roles);
  }

  @Post(':id/remind')
  @Roles('MANAGER', 'BOARD')
  remind(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.polls.remind(b, id, u.id, roles);
  }
}
