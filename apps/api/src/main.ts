import 'reflect-metadata';
import { apiVersion } from './release.js';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import * as helmetModule from 'helmet';

// helmet ships ESM + CJS typings; Vercel's builder type-checks with the CJS ones, so resolve either shape.
const helmet = ((helmetModule as unknown as { default?: unknown }).default ?? helmetModule) as (options?: { contentSecurityPolicy?: boolean }) => import('express').RequestHandler;
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const logger = new Logger('bootstrap');

  app.set('trust proxy', process.env.OROSI_PROXY_HOPS === '2' ? 2 : 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  // photos and documents travel as base64 JSON (at most 700 KB of file, about 950 KB encoded); everything else is far smaller
  app.useBodyParser('json', { limit: '1200kb' });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  const origins = (process.env.CORS_ORIGIN ?? 'http://localhost:3000,http://localhost:3002')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins, credentials: true });

  const doc = new DocumentBuilder()
    .setTitle('Orosi API')
    .setDescription('Building fiduciary finance. Amounts are integer rials as decimal strings.')
    .setVersion(apiVersion)
    .addCookieAuth('orosi_session')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));

  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3001);
  await app.listen(port, '0.0.0.0');
  // a proxy in front (nginx, or the panel's rewrite) reuses idle connections: keep ours open longer than it does,
  // or it may send a request down a socket we are closing (ECONNRESET)
  const server = app.getHttpServer() as import('node:http').Server;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  logger.log(`Orosi API listening on :${port} (docs at /api/docs)`);
}

// Not awaited at the top level: on Vercel the NestJS preset intercepts listen(), and a module that never
// finishes evaluating fails every invocation.
bootstrap().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
