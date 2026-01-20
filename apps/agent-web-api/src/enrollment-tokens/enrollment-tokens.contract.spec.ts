import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import * as request from 'supertest';

import { AppModule } from '../app.module';
import { HttpExceptionFilter } from '../shared/http-exception.filter';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';

describe('Enrollment tokens list contract', () => {
  let app: INestApplication;
  let pool: Pool;
  const authUser = {
    partner_user_id: '11111111-1111-1111-1111-111111111111',
    sub: 'sub-1',
    role: 'partner_admin',
    partner_id: '22222222-2222-2222-2222-222222222222',
    status: 'active',
  };

  beforeAll(async () => {
    jest.setTimeout(120000);

    process.env.DB_HOST = process.env.DB_HOST ?? 'localhost';
    process.env.DB_PORT = process.env.DB_PORT ?? '5433';
    process.env.DB_NAME = process.env.DB_NAME ?? 'agent_usage';
    process.env.DB_USER = process.env.DB_USER ?? 'agent_app';
    process.env.DB_PASSWORD = process.env.DB_PASSWORD ?? 'agent_password';
    process.env.DATABASE_SSL = process.env.DATABASE_SSL ?? 'false';
    process.env.PAGINATION_CURSOR_SECRET =
      process.env.PAGINATION_CURSOR_SECRET ?? 'dev-only-change-me-please';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IJwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          const req = context.switchToHttp().getRequest();
          req.authUser = authUser;
          return true;
        },
      })
      .overrideProvider(IRolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.use((req: any, _res: any, next: () => void) => {
      req.authUser = authUser;
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    pool = new Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('lists enrollment tokens for a tenant', async () => {
    await pool.query(
      `
        INSERT INTO partner_users (id, name, cognito_id, role, partner_id, status, created_by, updated_by)
        VALUES ($1, $2, $3, $4, $5, $6, $1, $1)
        ON CONFLICT (id) DO NOTHING
      `,
      [authUser.partner_user_id, 'Admin', authUser.sub, authUser.role, null, authUser.status],
    );
    await pool.query(
      `
        INSERT INTO partners (id, name, status, created_by, updated_by)
        VALUES ($1, $2, $3, $4, $4)
        ON CONFLICT (id) DO NOTHING
      `,
      [authUser.partner_id, 'Acme', 'active', authUser.partner_user_id],
    );
    await pool.query(
      `
        UPDATE partner_users
        SET partner_id = $1
        WHERE id = $2
      `,
      [authUser.partner_id, authUser.partner_user_id],
    );

    const tenantId = '33333333-3333-3333-3333-333333333333';
    await pool.query(
      `
        INSERT INTO tenants (id, partner_id, name, status, config, created_by, updated_by)
        VALUES ($1, $2, $3, $4, '{}'::jsonb, $5, $5)
        ON CONFLICT (id) DO NOTHING
      `,
      [tenantId, authUser.partner_id, 'Tenant 1', 'active', authUser.partner_user_id],
    );

    await pool.query(
      `
        INSERT INTO enrollment_tokens (
          id, tenant_id, partner_id, description, token_preview, token_hash, status, created_by, updated_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $7)
      `,
      [
        '44444444-4444-4444-4444-444444444444',
        tenantId,
        authUser.partner_id,
        'Initial',
        'abcd1234',
        'hash-1',
        authUser.partner_user_id,
      ],
    );

    const res = await request(app.getHttpServer())
      .get('/internal/v1/enrollment-tokens')
      .query({ tenant_id: tenantId, page_size: 50 })
      .expect(200);

    expect(res.body.total_count).toBeGreaterThan(0);
    expect(res.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          token_id: '44444444-4444-4444-4444-444444444444',
          tenant_id: tenantId,
          partner_id: authUser.partner_id,
          token_preview: '...abcd1234',
        }),
      ]),
    );
  });
});
