import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import * as request from 'supertest';

import { AppModule } from '../app.module';
import { HttpExceptionFilter } from '../shared/http-exception.filter';
import { ICognitoAuthService } from './cognito-auth.service.interface';
import { randomUUID } from 'crypto';

describe('Cognito auth signup contract', () => {
  let app: INestApplication;
  let pool: Pool;
  const signUp = jest.fn();

  beforeAll(async () => {
    jest.setTimeout(120000);

    process.env.DB_HOST = process.env.DB_HOST ?? 'localhost';
    process.env.DB_PORT = process.env.DB_PORT ?? '5433';
    process.env.DB_NAME = process.env.DB_NAME ?? 'agent_usage';
    process.env.DB_USER = process.env.DB_USER ?? 'agent_app';
    process.env.DB_PASSWORD = process.env.DB_PASSWORD ?? 'agent_password';
    process.env.DATABASE_SSL = process.env.DATABASE_SSL ?? 'false';
    process.env.COGNITO_AUDIENCE = process.env.COGNITO_AUDIENCE ?? 'local-contract-client';
    process.env.COGNITO_ISSUER = process.env.COGNITO_ISSUER ?? 'https://cognito-idp.local/test';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ICognitoAuthService)
      .useValue({ signUp })
      .compile();

    app = moduleRef.createNestApplication();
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

  it('creates partner + partner_user on signup', async () => {
    const cognitoSub = randomUUID();
    signUp.mockResolvedValue({
      UserSub: cognitoSub,
      UserConfirmed: false,
      CodeDeliveryDetails: { Destination: 'user@example.com' },
    });

    const email = `user-${Date.now()}@example.com`;
    const res = await request(app.getHttpServer())
      .post('/v1/auth/signup')
      .send({
        email,
        password: 'A-Strong-Password-123!',
        partner_name: 'Acme Co',
      })
      .expect(201);

    expect(res.body).toEqual({
      user_sub: cognitoSub,
      partner_id: expect.any(String),
      user_confirmed: expect.any(Boolean),
      code_delivery_details: expect.any(Object),
    });

    expect(signUp).toHaveBeenCalledWith(email, 'A-Strong-Password-123!');

    const partnerUserRes = await pool.query(
      `
        SELECT id, cognito_id, partner_id, created_by, updated_by, name
        FROM partner_users
        WHERE cognito_id = $1
        LIMIT 1
      `,
      [res.body.user_sub],
    );
    expect(partnerUserRes.rows.length).toBe(1);
    const partnerUser = partnerUserRes.rows[0];
    expect(partnerUser.partner_id).toBe(res.body.partner_id);
    expect(partnerUser.created_by).toBe(partnerUser.id);
    expect(partnerUser.updated_by).toBe(partnerUser.id);
    expect(partnerUser.name).toBe(email);

    const partnerRes = await pool.query(
      `
        SELECT id, created_by, updated_by
        FROM partners
        WHERE id = $1
        LIMIT 1
      `,
      [res.body.partner_id],
    );
    expect(partnerRes.rows.length).toBe(1);
    expect(partnerRes.rows[0].created_by).toBe(partnerUser.id);
    expect(partnerRes.rows[0].updated_by).toBe(partnerUser.id);
  });
});
