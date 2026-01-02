import 'reflect-metadata';

import { Logger, RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

import { AppModule } from './app.module';
import { HttpExceptionFilter } from './shared/http-exception.filter';
import { RequestIdMiddleware } from './shared/request-id.middleware';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.use(RequestIdMiddleware());

  // When deployed behind a TLS-terminating proxy (ALB, CloudFront, API Gateway),
  // trust `X-Forwarded-*` so Nest/Express can correctly infer protocol/host.
  // Important: mixed-content must still be fixed by the browser client using an
  // HTTPS URL (or a same-origin proxy); this only affects server-side behavior.
  if (process.env.TRUST_PROXY === 'true') {
    const instance: any = app.getHttpAdapter().getInstance();
    if (instance && typeof instance.set === 'function') {
      instance.set('trust proxy', 1);
    }
  }

  // CORS is required for browser-based clients (preflight OPTIONS requests).
  // Default: allow all origins in dev; lock down via CORS_ORIGINS in deploys.
  const corsOriginsRaw = process.env.CORS_ORIGINS?.trim();
  const corsOrigins =
    corsOriginsRaw && corsOriginsRaw.length > 0
      ? corsOriginsRaw.split(',').map((s) => s.trim())
      : true;
  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['authorization', 'content-type', 'x-request-id', 'idempotency-key'],
    exposedHeaders: ['x-request-id'],
    credentials: true,
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  app.setGlobalPrefix('v1', {
    exclude: [
      { path: 'healthz', method: RequestMethod.ALL },
      { path: 'readyz', method: RequestMethod.ALL },
    ],
  });

  const swagger = new DocumentBuilder()
    .setTitle('Scalepad Webapp Backend API')
    .setVersion('v1')
    .addBearerAuth()
    .build();
  const doc = SwaggerModule.createDocument(app, swagger);
  SwaggerModule.setup('docs', app, doc);

  const port = process.env.PORT ? Number(process.env.PORT) : 3100;
  await app.listen(port);

  Logger.log(`Listening on :${port}`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
