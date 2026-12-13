import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { type Audience, LobbyService } from './lobby.service.js';

class PackageDto {
  @IsString() unitId!: string;
  @IsOptional() @IsString() @Length(0, 40) carrier?: string;
  @IsOptional() @IsString() @Length(0, 120) description?: string;
  @IsOptional() @IsString() @Length(0, 20) shelf?: string;
  @IsOptional() @IsBoolean() perishable?: boolean;
}
class PickupDto {
  @IsOptional() @IsString() @Length(0, 8) code?: string;
  @IsString() @Length(2, 60) by!: string;
  @IsOptional() @IsString() @Length(0, 200) override?: string;
}
class ReasonDto {
  @IsString() @Length(3, 200) reason!: string;
}
class AnnounceDto {
  @IsString() unitId!: string;
  @IsString() @Length(2, 60) name!: string;
  @IsOptional() @IsIn(['GUEST', 'DELIVERY', 'SERVICE', 'OTHER']) kind?: string;
  @IsOptional() @IsString() @Length(0, 20) plate?: string;
  @IsOptional() @IsString() @Length(0, 200) note?: string;
  @IsOptional() @IsString() passId?: string;
}
class ExpectDto {
  @IsOptional() @IsString() unitId?: string;
  @IsString() @Length(2, 60) name!: string;
  @IsOptional() @IsString() @Length(0, 20) phone?: string;
  @IsString() on!: string;
  @IsOptional() @IsString() @Length(0, 200) note?: string;
}
class AnswerDto {
  @IsIn(['ADMIT', 'WAIT', 'DECLINE']) answer!: 'ADMIT' | 'WAIT' | 'DECLINE';
  @IsOptional() @IsString() @Length(0, 200) note?: string;
}
class MoveDto {
  @IsIn(['ADMITTED', 'TURNED_AWAY', 'LEFT']) to!: 'ADMITTED' | 'TURNED_AWAY' | 'LEFT';
  @IsOptional() @IsString() @Length(0, 200) note?: string;
}
class PassDto {
  @IsOptional() @IsString() unitId?: string;
  @IsString() @Length(2, 60) name!: string;
  @IsOptional() @IsString() @Length(0, 20) phone?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(7) @Type(() => Number) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() @IsDateString() until?: string;
  @IsOptional() @IsString() @Length(0, 200) note?: string;
}
class DeskNoteDto {
  @IsOptional() @IsString() unitId?: string;
  @IsOptional() @IsString() @Length(0, 500) text?: string;
  @IsOptional() @IsString() quietFrom?: string;
  @IsOptional() @IsString() quietTo?: string;
  @IsOptional() @IsBoolean() holdPackages?: boolean;
}
class LogDto {
  @IsOptional() @IsIn(['note', 'handover', 'incident']) kind?: string;
  @IsString() @Length(2, 2000) text!: string;
}
class NoticeDto {
  @IsString() @Length(3, 120) title!: string;
  @IsOptional() @IsString() @Length(0, 2000) body?: string;
  @IsObject() audience!: Audience;
  @IsOptional() @IsBoolean() urgent?: boolean;
}
class BlockDto {
  @IsArray() @ArrayMaxSize(2000) @IsString({ each: true }) unitIds!: string[];
  @IsOptional() @IsString() @Length(0, 20) block?: string;
}

/** «لابی‌من»: the front desk, and what residents tell it. */
@ApiTags('lobby')
@Controller('buildings/:buildingId/lobby')
export class LobbyController {
  constructor(private readonly lobby: LobbyService) {}

  @Get('desk')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  desk(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.lobby.desk(b, roles);
  }

  @Get('mine')
  mine(@Param('buildingId') b: string, @CurrentUser() u: SessionUser) {
    return this.lobby.mine(b, u.id);
  }

  @Post('packages')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  logPackage(@Param('buildingId') b: string, @Body() dto: PackageDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.logPackage(b, dto, u.id, roles);
  }

  @Post('packages/:id/pickup')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  pickup(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: PickupDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.pickup(b, id, dto, u.id, roles);
  }

  @Post('packages/:id/return')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  returnPackage(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: ReasonDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.returnPackage(b, id, dto.reason, u.id, roles);
  }

  @Post('visits')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  announce(@Param('buildingId') b: string, @Body() dto: AnnounceDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.announce(b, dto, u.id, roles);
  }

  @Post('visits/expect')
  expect(@Param('buildingId') b: string, @Body() dto: ExpectDto, @CurrentUser() u: SessionUser) {
    return this.lobby.expect(b, dto, u.id);
  }

  @Post('visits/:id/answer')
  answer(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: AnswerDto, @CurrentUser() u: SessionUser) {
    return this.lobby.answer(b, id, dto, u.id);
  }

  @Post('visits/:id/move')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  move(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: MoveDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.deskMove(b, id, dto, u.id, roles);
  }

  @Post('visits/:id/cancel')
  cancel(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser) {
    return this.lobby.cancelVisit(b, id, u.id);
  }

  @Post('passes')
  addPass(@Param('buildingId') b: string, @Body() dto: PassDto, @CurrentUser() u: SessionUser) {
    return this.lobby.addPass(b, dto, u.id);
  }

  @Delete('passes/:id')
  revokePass(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.revokePass(b, id, u.id, roles);
  }

  @Put('note')
  setNote(@Param('buildingId') b: string, @Body() dto: DeskNoteDto, @CurrentUser() u: SessionUser) {
    return this.lobby.setDeskNote(b, dto, u.id);
  }

  @Get('log')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD', 'ACCOUNTANT')
  log(@Param('buildingId') b: string, @CurrentRoles() roles: Role[]) {
    return this.lobby.log(b, roles);
  }

  @Post('log')
  @Roles('LOBBY', 'STAFF', 'MANAGER', 'BOARD')
  addLog(@Param('buildingId') b: string, @Body() dto: LogDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.addLog(b, dto, u.id, roles);
  }

  @Get('notices')
  @Roles('LOBBY', 'MANAGER', 'BOARD')
  notices(@Param('buildingId') b: string) {
    return this.lobby.notices(b);
  }

  @Post('notices')
  @Roles('LOBBY', 'MANAGER', 'BOARD')
  sendNotice(@Param('buildingId') b: string, @Body() dto: NoticeDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.sendNotice(b, dto, u.id, roles);
  }

  @Put('blocks')
  @Roles('MANAGER', 'BOARD')
  setBlock(@Param('buildingId') b: string, @Body() dto: BlockDto, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.lobby.setBlock(b, dto.unitIds, dto.block ?? null, u.id, roles);
  }
}
