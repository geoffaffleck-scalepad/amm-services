import 'reflect-metadata';

import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

import { AppModule } from './app.module';
import { AuthService } from './auth/auth.service';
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

  // Support nested query params (e.g. `filter[field]=eq:value`) for ScalePad API standards.
  // Express default is "simple" parsing which does not decode bracket notation.
  {
    const instance: any = app.getHttpAdapter().getInstance();
    if (instance && typeof instance.set === 'function') {
      instance.set('query parser', 'extended');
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

  const swagger = new DocumentBuilder()
    .setTitle('Scalepad Webapp Backend API')
    .setVersion('v1')
    .addBearerAuth()
    .build();
  const docAll = SwaggerModule.createDocument(app, swagger);

  // Public docs must be available at `/docs` (downstream base path). Internal docs
  // must be available at `/internal/docs` and require auth.
  const publicDoc = {
    ...docAll,
    paths: Object.fromEntries(
      Object.entries(docAll.paths ?? {}).filter(([path]) => !path.startsWith('/internal/')),
    ),
  };
  const internalDoc = {
    ...docAll,
    paths: Object.fromEntries(
      Object.entries(docAll.paths ?? {}).filter(([path]) => path.startsWith('/internal/')),
    ),
  };

  const express: any = app.getHttpAdapter().getInstance();

  // Public OpenAPI JSON (for codegen / tooling)
  express.get('/docs-json', (_req: any, res: any) => res.json(publicDoc));
  // Public Swagger UI
  SwaggerModule.setup('docs', app, publicDoc);

  const auth = app.get(AuthService);
  const requireAuth = async (req: any, res: any, next: any) => {
    try {
      const header = req.header?.('authorization') ?? req.headers?.authorization;
      if (!header)
        return res.status(401).json({
          errors: [{ code: 'UNAUTHENTICATED', title: 'Unauthorized', detail: 'Missing Authorization' }],
        });
      const [scheme, token] = String(header).split(' ');
      if (scheme !== 'Bearer' || !token)
        return res.status(401).json({
          errors: [
            { code: 'UNAUTHENTICATED', title: 'Unauthorized', detail: 'Invalid Authorization header' },
          ],
        });
      await auth.authenticateBearerToken(token);
      return next();
    } catch {
      return res.status(401).json({
        errors: [{ code: 'UNAUTHENTICATED', title: 'Unauthorized', detail: 'Invalid token' }],
      });
    }
  };

  // Internal OpenAPI JSON (auth required)
  express.get('/internal/docs-json', requireAuth, (_req: any, res: any) => res.json(internalDoc));
  // Internal Swagger UI (auth required)
  express.use('/internal/docs', requireAuth);
  SwaggerModule.setup('internal/docs', app, internalDoc, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  const port = process.env.PORT ? Number(process.env.PORT) : 3100;
  await app.listen(port);

  Logger.log(`Listening on :${port}`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
