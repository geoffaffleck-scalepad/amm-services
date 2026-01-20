import { DataSource } from 'typeorm';

type AwsSecretShape = {
  engine?: string;
  host?: string;
  username?: string;
  user?: string;
  password?: string;
  dbname?: string;
  database?: string;
  dbName?: string;
  port?: number | string;
  url?: string;
  uri?: string;
  connectionString?: string;
  connection_string?: string;
};

const tryBuildUrlFromAwsSecret = (raw: string): string | null => {
  if (!(raw.startsWith('{') && raw.endsWith('}'))) return null;
  let parsed: AwsSecretShape;
  try {
    parsed = JSON.parse(raw) as AwsSecretShape;
  } catch {
    return null;
  }

  const directUrl =
    parsed.url ??
    parsed.uri ??
    parsed.connectionString ??
    parsed.connection_string ??
    null;
  if (directUrl && directUrl.trim().length > 0) return directUrl.trim();

  const engine = (parsed.engine ?? 'postgres').toLowerCase();
  if (!engine.includes('postgres')) return null;

  const host = parsed.host ?? process.env.DB_HOST;
  const username = parsed.username ?? parsed.user ?? process.env.DB_USER;
  const password = parsed.password ?? process.env.DB_PASSWORD ?? '';
  const dbname =
    parsed.dbname ??
    parsed.database ??
    parsed.dbName ??
    process.env.DB_NAME ??
    null;
  const portRaw = parsed.port ?? process.env.DB_PORT ?? '5432';
  const port = typeof portRaw === 'number' ? portRaw : Number(portRaw);

  if (!host || !username || !dbname || Number.isNaN(port) || port <= 0) return null;

  const hostForUrl =
    host.includes(':') && !host.startsWith('[') && !host.endsWith(']')
      ? `[${host}]`
      : host;
  const userEnc = encodeURIComponent(username);
  const passEnc = encodeURIComponent(password);
  const dbEnc = encodeURIComponent(dbname);

  return `postgres://${userEnc}:${passEnc}@${hostForUrl}:${port}/${dbEnc}`;
};

const buildDatabaseUrl = (): string => {
  const explicitUrl = process.env.DATABASE_URL?.trim();
  if (explicitUrl) {
    const fromAwsSecret = tryBuildUrlFromAwsSecret(explicitUrl);
    return fromAwsSecret ?? explicitUrl;
  }

  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const fallback =
    nodeEnv === 'production'
      ? {}
      : {
          DB_HOST: 'localhost',
          DB_PORT: '5433',
          DB_NAME: 'agent_usage',
          DB_USER: 'agent_app',
          DB_PASSWORD: 'agent_password',
        };

  const host = (process.env.DB_HOST ?? fallback.DB_HOST)?.trim();
  const port = (process.env.DB_PORT ?? fallback.DB_PORT ?? '5432').trim();
  const name = (process.env.DB_NAME ?? fallback.DB_NAME)?.trim();
  const user = (process.env.DB_USER ?? fallback.DB_USER)?.trim();
  const password = process.env.DB_PASSWORD ?? fallback.DB_PASSWORD ?? '';

  if (!host || !name || !user) {
    throw new Error(
      'DATABASE_URL is required, or DB_HOST/DB_NAME/DB_USER/DB_PASSWORD must be set',
    );
  }

  const hostForUrl =
    host.includes(':') && !host.startsWith('[') && !host.endsWith(']')
      ? `[${host}]`
      : host;
  const userEnc = encodeURIComponent(user);
  const passEnc = encodeURIComponent(password);
  const dbEnc = encodeURIComponent(name);

  return `postgres://${userEnc}:${passEnc}@${hostForUrl}:${port}/${dbEnc}`;
};

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: buildDatabaseUrl(),
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  migrationsTableName: 'typeorm_migrations',
  migrations: [__dirname + '/migrations/[0-9]*.{ts,js}'],
  entities: [__dirname + '/entities/*.{ts,js}'],
});
