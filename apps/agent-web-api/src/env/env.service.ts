import { Injectable } from '@nestjs/common';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.string().optional(),
  LOG_LEVEL: z.string().optional(),

  COGNITO_ISSUER: z.string().min(1),
  COGNITO_AUDIENCE: z.string().min(1),

  // Database connection:
  // - Preferred for deploys: DATABASE_URL (often supplied via Secrets Manager)
  // - Local/dev convenience: DB_* parts, which will be assembled into DATABASE_URL
  //   with proper URL-encoding for the username/password.
  DATABASE_URL: z.string().min(1).optional(),
  DB_HOST: z.string().min(1).optional(),
  DB_PORT: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : 5432)),
  DB_NAME: z.string().min(1).optional(),
  DB_USER: z.string().min(1).optional(),
  DB_PASSWORD: z.string().min(1).optional(),
  DATABASE_SSL: z
    .string()
    .optional()
    .transform((v) => v === 'true'),

  // Auth mapping table (new name). Back-compat: if DB_TABLE_PARTNER_USERS is
  // not set but DB_TABLE_ADMIN_USERS is set, we will use DB_TABLE_ADMIN_USERS.
  DB_TABLE_PARTNER_USERS: z.string().default('partner_users'),
  DB_TABLE_ADMIN_USERS: z.string().optional(),
  DB_TABLE_PARTNERS: z.string().default('partners'),
  DB_TABLE_TENANTS: z.string().default('tenants'),
  DB_TABLE_DEPARTMENTS: z.string().default('departments'),
  DB_TABLE_USERS: z.string().default('users'),
  DB_TABLE_USER_DEPARTMENT_HISTORY: z.string().default('user_department_history'),
  DB_TABLE_DEVICES: z.string().default('devices'),
  DB_TABLE_DEVICE_INFORMATION: z.string().default('device_information'),
  DB_TABLE_DEVICE_SETTINGS_DAILY: z.string().default('device_settings_daily'),
  DB_TABLE_USER_SETTINGS_DAILY: z.string().default('user_settings_daily'),
  DB_TABLE_INSTALLED_SOFTWARE_DEVICE_APPS: z
    .string()
    .default('installed_software_device_apps'),
  DB_TABLE_APP_ACTIVITY_DEPT_DAILY: z.string().default('usage_daily_app_department'),
  DB_TABLE_APP_ACTIVITY_TENANT_DAILY: z.string().default('usage_daily_app_tenant'),
  DB_TABLE_WEB_ACTIVITY_DEPT_DAILY: z.string().default('usage_daily_web_department'),
  DB_TABLE_WEB_ACTIVITY_TENANT_DAILY: z.string().default('usage_daily_web_tenant'),
  DB_TABLE_DEPT_USAGE_DAILY: z.string().default('department_usage_daily'),
  DB_TABLE_APPLICATION_CATALOG: z.string().default('application_catalog'),

  PRIVACY_MIN_GROUP_THRESHOLD: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : 5)),

  // Used to encrypt pagination cursors so they are opaque to clients.
  // Must be stable across deploys to allow cursor reuse.
  PAGINATION_CURSOR_SECRET: z.string().min(16),

  INGESTION_API_BASE_URL: z.string().min(1),
  INGESTION_API_TIMEOUT_MS: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : 5000)),
  IDEMPOTENCY_KEY_HEADER: z.string().optional().default('Idempotency-Key'),
});

type ParsedEnv = z.infer<typeof envSchema>;

// The runtime environment the application uses. This makes `DATABASE_URL`
// non-optional because we always derive it from DB parts when it isn't provided.
export type Env = Omit<ParsedEnv, 'DATABASE_URL'> & { DATABASE_URL: string };

@Injectable()
export class EnvService {
  private readonly env: Env;

  constructor() {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      const message = parsed.error.errors
        .map((e) => `${e.path.join('.')}: ${e.message}`)
        .join(', ');
      throw new Error(`Invalid environment: ${message}`);
    }
    const raw: ParsedEnv = parsed.data;

    // Derive DATABASE_URL if it was not provided (local/dev ergonomics).
    const databaseUrlRaw = raw.DATABASE_URL ?? this.buildDatabaseUrlFromParts(raw);
    const databaseUrl = this.normalizeDatabaseUrl(databaseUrlRaw, raw);

    this.env = {
      ...raw,
      DATABASE_URL: databaseUrl,
      DB_TABLE_PARTNER_USERS:
        process.env.DB_TABLE_PARTNER_USERS ??
        process.env.DB_TABLE_ADMIN_USERS ??
        raw.DB_TABLE_PARTNER_USERS,
    };
  }

  private buildDatabaseUrlFromParts(raw: ParsedEnv): string {
    const missing: string[] = [];
    if (!raw.DB_HOST) missing.push('DB_HOST');
    if (!raw.DB_NAME) missing.push('DB_NAME');
    if (!raw.DB_USER) missing.push('DB_USER');
    if (!raw.DB_PASSWORD) missing.push('DB_PASSWORD');
    if (missing.length > 0) {
      throw new Error(
        `Invalid environment: DATABASE_URL is required, or all of (${missing.join(
          ', ',
        )}) must be set`,
      );
    }

    const host = raw.DB_HOST!;
    const hostForUrl =
      host.includes(':') && !host.startsWith('[') && !host.endsWith(']')
        ? `[${host}]`
        : host;

    // RFC 3986: username/password should be URL-encoded in a URI.
    const user = encodeURIComponent(raw.DB_USER!);
    const pass = encodeURIComponent(raw.DB_PASSWORD!);
    const db = encodeURIComponent(raw.DB_NAME!);
    const port = raw.DB_PORT ?? 5432;

    return `postgres://${user}:${pass}@${hostForUrl}:${port}/${db}`;
  }

  private normalizeDatabaseUrl(rawUrl: string, env: ParsedEnv): string {
    const trimmed = rawUrl.trim();

    // Common case: already a URL.
    if (trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://')) {
      return trimmed;
    }

    // Common deploy case: AWS RDS-managed Secrets Manager secret (JSON) injected
    // into DATABASE_URL by ECS. Example shape:
    // { "engine":"postgres", "host":"...", "username":"...", "password":"...", "dbname":"...", "port":5432 }
    const fromAwsJson = this.tryBuildDatabaseUrlFromAwsSecretJson(trimmed, env);
    if (fromAwsJson) return fromAwsJson;

    // Fall back to whatever was provided; downstream will error with a stable
    // "Database unavailable" response.
    return trimmed;
  }

  private tryBuildDatabaseUrlFromAwsSecretJson(
    raw: string,
    env: ParsedEnv,
  ): string | null {
    if (!(raw.startsWith('{') && raw.endsWith('}'))) return null;

    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== 'object') return null;

    // Some users store a direct URL under a key.
    for (const key of ['url', 'uri', 'connectionString', 'connection_string']) {
      const val = parsed[key];
      if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    }

    const engine = typeof parsed.engine === 'string' ? parsed.engine : 'postgres';
    const engineLower = engine.toLowerCase();
    if (!engineLower.includes('postgres')) return null;

    // Allow "credentials-only" secrets, where host/db/port are provided as
    // normal (non-secret) env vars and username/password are in Secrets Manager.
    const host =
      typeof parsed.host === 'string'
        ? parsed.host
        : typeof env.DB_HOST === 'string'
          ? env.DB_HOST
          : null;
    const username =
      typeof parsed.username === 'string'
        ? parsed.username
        : typeof parsed.user === 'string'
          ? parsed.user
          : typeof env.DB_USER === 'string'
            ? env.DB_USER
          : null;
    const password =
      typeof parsed.password === 'string'
        ? parsed.password
        : typeof env.DB_PASSWORD === 'string'
          ? env.DB_PASSWORD
          : null;
    const dbname =
      typeof parsed.dbname === 'string'
        ? parsed.dbname
        : typeof parsed.database === 'string'
          ? parsed.database
          : typeof parsed.dbName === 'string'
            ? parsed.dbName
            : typeof env.DB_NAME === 'string'
              ? env.DB_NAME
            : null;
    const port =
      typeof parsed.port === 'number'
        ? parsed.port
        : typeof parsed.port === 'string' && parsed.port.trim().length > 0
          ? Number(parsed.port)
          : typeof env.DB_PORT === 'number'
            ? env.DB_PORT
          : 5432;

    if (!host || !username || password === null || !dbname) return null;
    if (Number.isNaN(port) || port <= 0) return null;

    const hostForUrl =
      host.includes(':') && !host.startsWith('[') && !host.endsWith(']')
        ? `[${host}]`
        : host;

    const userEnc = encodeURIComponent(username);
    const passEnc = encodeURIComponent(password);
    const dbEnc = encodeURIComponent(dbname);

    return `postgres://${userEnc}:${passEnc}@${hostForUrl}:${port}/${dbEnc}`;
  }

  get<K extends keyof Env>(key: K): Env[K] {
    return this.env[key];
  }
}
