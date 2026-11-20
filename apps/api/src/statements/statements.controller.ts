import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { StatementsService } from './statements.service.js';

@ApiTags('statements')
@Controller()
export class StatementsController {
  constructor(private readonly statements: StatementsService) {}

  @Get('statements')
  mine(@CurrentUser() user: SessionUser) {
    return this.statements.mine(user.id);
  }

  @Get('statements/:id')
  get(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    return this.statements.get(user.id, id);
  }

  @Public()
  @Get('v/:id')
  verify(@Param('id') id: string) {
    return this.statements.verify(id);
  }
}
