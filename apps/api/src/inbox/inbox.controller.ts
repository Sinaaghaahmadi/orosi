import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsOptional, IsString } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentUser } from '../auth/decorators.js';
import { InboxService } from './inbox.service.js';

class ReadDto {
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) ids?: string[];
}

/** Every member's own in-app inbox. */
@ApiTags('inbox')
@Controller('buildings/:buildingId/inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  list(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.inbox.list(b, u.id);
  }

  @Get('count')
  count(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.inbox.count(b, u.id);
  }

  @Post('read')
  read(@Param('buildingId') b: string, @Body() dto: ReadDto, @CurrentUser() u: SessionUser) {
    return this.inbox.read(b, u.id, dto.ids);
  }
}
