import { apiVersion, deployedRevision } from '../release.js';
import { Controller, Get, Module, Header, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('health')
@Controller('health')
class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'no-store')
  async health() {
    const db = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      Logger.error('Database health check failed', 'HealthController');
      throw new ServiceUnavailableException({ status: 'degraded', db: 'down', time: new Date().toISOString() });
    }
    return { status: 'ok', db, version: apiVersion, revision: deployedRevision(), time: new Date().toISOString() };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
