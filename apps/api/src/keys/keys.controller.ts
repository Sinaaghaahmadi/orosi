import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { KeysService } from './keys.service.js';

class KeyDto {
  @IsOptional() @IsString() unitId?: string;
  @IsIn(['HANDOFF', 'SPARE']) kind!: 'HANDOFF' | 'SPARE';
  @IsString() @Length(2, 80) label!: string;
  @IsOptional() @IsString() @Length(0, 80) forName?: string;
  @IsOptional() @IsString() @Length(0, 20) forPhone?: string;
  @IsOptional() @IsInt() @Min(1) @Max(30) days?: number;
  @IsOptional() @IsString() @Length(0, 20) slot?: string;
}
class DropOffDto extends KeyDto {
  @IsString() declare unitId: string;
}
class ReceiveDto {
  @IsOptional() @IsString() @Length(0, 20) slot?: string;
}
class GiveDto {
  @IsOptional() @IsString() @Length(0, 20) code?: string;
  @IsString() @Length(1, 80) givenTo!: string;
  @IsOptional() @IsString() @Length(0, 300) override?: string;
}

/** «کلید امانتی» */
@ApiTags('keys')
@Controller('buildings/:buildingId/keys')
export class KeysController {
  constructor(private readonly keys: KeysService) {}

  @Get('mine')
  mine(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.keys.mine(b, u.id);
  }

  @Post()
  announce(@Param('buildingId') b: string, @Body() dto: KeyDto, @CurrentUser() u: SessionUser) {
    return this.keys.announce(b, dto, u.id);
  }

  @Post(':id/cancel')
  cancel(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.keys.cancel(b, id, u.id, roles);
  }

  @Get('desk')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  desk(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.keys.desk(b, roles);
  }

  @Post('desk')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  dropOff(@Param('buildingId') b: string, @Body() dto: DropOffDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.keys.dropOff(b, dto, u.id, roles);
  }

  @Post(':id/receive')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  receive(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: ReceiveDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.keys.receive(b, id, dto, u.id, roles);
  }

  @Post(':id/give')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  give(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: GiveDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.keys.give(b, id, dto, u.id, roles);
  }
}
