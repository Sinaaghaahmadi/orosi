import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    let connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    const url = new URL(connectionString);
    const lab = process.env.VERCEL_ENV==='preview' && process.env.OROSI_LAB==='yes';
    if(process.env.VERCEL_GIT_COMMIT_REF==='preview/orosi-lab-31'&&!lab)throw new Error('Lab isolation required');
    if(lab){
      if(!process.env.JWT_SECRET||process.env.PLATFORM_QA!=='isolated')throw new Error('Missing lab configuration');
      url.pathname='/orosi_lab_31';
      url.searchParams.delete('schema');
      connectionString=url.href;
    }
    if (url.searchParams.get('sslmode') === 'require' && !url.searchParams.has('uselibpqcompat')) {
      url.searchParams.set('sslmode', 'verify-full');
      connectionString = url.href;
    }
    super({ adapter: new PrismaPg({ connectionString }, !lab && process.env.VERCEL_ENV === 'preview' && process.env.PLATFORM_QA === 'isolated' ? { schema: 'orosi_qa_26' } : undefined) });
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log('connected to PostgreSQL');
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
