import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { PeriodsService } from './periods.service.js';

const STAFF_ROLES: readonly Role[] = ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'];

class CloseDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(31) dueDay?: number;
}

@ApiTags('periods')
@Controller('buildings/:buildingId/periods')
export class PeriodsController {
  constructor(private readonly periods: PeriodsService) {}

  @Get()
  lattice(@Param('buildingId') buildingId: string, @Query('year', new ParseIntPipe({ optional: true })) year?: number) {
    return this.periods.yearLattice(buildingId, year);
  }

  @Get(':year/:month/report')
  report(@Param('buildingId') buildingId: string, @Param('year', ParseIntPipe) year: number, @Param('month', ParseIntPipe) month: number, @CurrentRoles() roles: Role[]) {
    const staff = roles.some((r) => STAFF_ROLES.includes(r));
    return this.periods.report(buildingId, year, month, staff ? 'staff' : 'owner');
  }

  @Post(':year/:month/close')
  @Roles('ACCOUNTANT')
  close(
    @Param('buildingId') buildingId: string,
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Body() dto: CloseDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.periods.close(buildingId, year, month, user.id, dto.dueDay);
  }

  @Post(':year/:month/publish')
  @Roles('ACCOUNTANT', 'MANAGER')
  publish(@Param('buildingId') buildingId: string, @Param('year', ParseIntPipe) year: number, @Param('month', ParseIntPipe) month: number, @CurrentUser() user: SessionUser) {
    return this.periods.publish(buildingId, year, month, user.id);
  }
}
