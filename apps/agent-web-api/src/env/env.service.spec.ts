import { EnvService } from './env.service';

function withEnv<T>(env: Record<string, string | undefined>, fn: () => T): T {
  const original = { ...process.env };
  try {
    for (const [k, v] of Object.entries(env)) {
      if (typeof v === 'undefined') delete process.env[k];
      else process.env[k] = v;
    }
    return fn();
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!(key in original)) delete process.env[key];
    }
    for (const [key, value] of Object.entries(original)) {
      if (typeof value === 'undefined') delete process.env[key];
      else process.env[key] = value;
    }
  }
}

describe('EnvService', () => {
  test('normalizes DATABASE_URL when it is an AWS RDS Secrets Manager JSON payload', () => {
    const rdsSecretJson = JSON.stringify({
      engine: 'postgres',
      host: 'example.cluster-abcdefghijkl.us-east-2.rds.amazonaws.com',
      username: 'agent_app',
      password: 'p@ss:word',
      dbname: 'agent_usage',
      port: 5432,
    });

    const env = withEnv(
      {
        DATABASE_URL: rdsSecretJson,
        DATABASE_SSL: 'true',
        COGNITO_ISSUER: 'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_TEST',
        COGNITO_AUDIENCE: 'test-client-id',
        INGESTION_API_BASE_URL: 'https://example.execute-api.us-east-2.amazonaws.com',
        PAGINATION_CURSOR_SECRET: 'test-secret-please-change-me',
      },
      () => new EnvService(),
    );

    expect(env.get('DATABASE_URL')).toBe(
      'postgres://agent_app:p%40ss%3Aword@example.cluster-abcdefghijkl.us-east-2.rds.amazonaws.com:5432/agent_usage',
    );
  });

  test('leaves a postgres:// DATABASE_URL unchanged', () => {
    const url = 'postgres://u:p@localhost:5432/db';

    const env = withEnv(
      {
        DATABASE_URL: url,
        DATABASE_SSL: 'false',
        COGNITO_ISSUER: 'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_TEST',
        COGNITO_AUDIENCE: 'test-client-id',
        INGESTION_API_BASE_URL: 'https://example.execute-api.us-east-2.amazonaws.com',
        PAGINATION_CURSOR_SECRET: 'test-secret-please-change-me',
      },
      () => new EnvService(),
    );

    expect(env.get('DATABASE_URL')).toBe(url);
  });

  test('supports credentials-only JSON secret when DB_HOST/DB_NAME are provided via env', () => {
    const credsOnlyJson = JSON.stringify({
      username: 'agent_app',
      password: 'secret',
    });

    const env = withEnv(
      {
        DATABASE_URL: credsOnlyJson,
        DB_HOST: 'scalepad-agent-dev.cpmisqauicg4.us-east-2.rds.amazonaws.com',
        DB_NAME: 'agent_usage',
        DB_PORT: '5432',
        DATABASE_SSL: 'true',
        COGNITO_ISSUER: 'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_TEST',
        COGNITO_AUDIENCE: 'test-client-id',
        INGESTION_API_BASE_URL: 'https://example.execute-api.us-east-2.amazonaws.com',
        PAGINATION_CURSOR_SECRET: 'test-secret-please-change-me',
      },
      () => new EnvService(),
    );

    expect(env.get('DATABASE_URL')).toBe(
      'postgres://agent_app:secret@scalepad-agent-dev.cpmisqauicg4.us-east-2.rds.amazonaws.com:5432/agent_usage',
    );
  });
});
