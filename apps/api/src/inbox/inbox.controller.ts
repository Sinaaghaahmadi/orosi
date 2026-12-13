import { Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentUser } from '../auth/decorators.js';
import { InboxService, type Section, SECTIONS } from './inbox.service.js';

class ReadDto {
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) ids?: string[];
}

class ListQuery {
  @IsOptional() @IsIn(Object.keys(SECTIONS)) section?: Section;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === '1' || value === true) @IsBoolean() unread?: boolean;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === '1' || value === true) @IsBoolean() urgent?: boolean;
  @IsOptional() @IsString() before?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) take?: number;
}

/** Every member's own in-app inbox. */
@ApiTags('inbox')
@Controller('buildings/:buildingId/inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  list(@Param('buildingId') b: string, @Query() q: ListQuery, @CurrentUser() u: SessionUser) {
    return this.inbox.list(b, u.id, q);
  }

  @Get('count')
  count(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.inbox.count(b, u.id);
  }

  @Get(':id')
  async get(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser) {
    const n = await this.inbox.get(b, u.id, id);
    if (!n) throw new NotFoundException('این اعلان پیدا نشد');
    return n;
  }

  @Post('read')
  read(@Param('buildingId') b: string, @Body() dto: ReadDto, @CurrentUser() u: SessionUser) {
    return this.inbox.read(b, u.id, dto.ids);
  }
}
