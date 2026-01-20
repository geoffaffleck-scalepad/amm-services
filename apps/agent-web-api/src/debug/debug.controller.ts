import {
  Controller,
  ForbiddenException,
  Get,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { IDatabaseService } from '../db/database.service.interface';
import { IEnvService } from '../env/env.service.interface';
import { JwtVerifyOnlyGuard } from '../auth/jwt-verify-only.guard';

@ApiTags('debug')
@ApiBearerAuth()
@UseGuards(JwtVerifyOnlyGuard)
@Controller('internal/v1/debug')
export class DebugController {
  constructor(
    private readonly env: IEnvService,
    private readonly db: IDatabaseService,
  ) {}

  private parseDbConfigFromDatabaseUrl(urlOrJson: string): {
    host: string | null;
    port: number | null;
    database: string | null;
    user: string | null;
  } {
    const raw = (urlOrJson ?? '').trim();
    if (raw.length === 0) return { host: null, port: null, database: null, user: null };

    try {
      const url = new URL(raw);
      return {
        host: url.hostname || null,
        port: url.port ? Number(url.port) : null,
        database: url.pathname.replace(/^\//, '') || null,
        user: url.username || null,
      };
    } catch {
      // Not a URL (likely JSON secret payload). Best-effort parse.
    }

    if (!(raw.startsWith('{') && raw.endsWith('}'))) {
      return { host: null, port: null, database: null, user: null };
    }

    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { host: null, port: null, database: null, user: null };
    }
    if (!parsed || typeof parsed !== 'object') {
      return { host: null, port: null, database: null, user: null };
    }

    const host = typeof parsed.host === 'string' ? parsed.host : null;
    const database =
      typeof parsed.dbname === 'string'
        ? parsed.dbname
        : typeof parsed.database === 'string'
          ? parsed.database
          : typeof parsed.dbName === 'string'
            ? parsed.dbName
            : null;
    const port =
      typeof parsed.port === 'number'
        ? parsed.port
        : typeof parsed.port === 'string' && parsed.port.trim().length > 0
          ? Number(parsed.port)
          : null;
    const user =
      typeof parsed.username === 'string'
        ? parsed.username
        : typeof parsed.user === 'string'
          ? parsed.user
          : null;

    return {
      host,
      port: Number.isNaN(port as any) ? null : port,
      database,
      user,
    };
  }

  @Get('db')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        connected: {
          type: 'object',
          properties: {
            host: { type: 'string' },
            server_addr: { type: 'string', nullable: true },
            port: { type: 'number' },
            database: { type: 'string' },
            ssl: { type: 'boolean' },
            user: { type: 'string', nullable: true },
            auth_source: { type: 'string', enum: ['DATABASE_URL', 'DB_PARTS'] },
            password_set: { type: 'boolean' },
          },
          required: [
            'host',
            'server_addr',
            'port',
            'database',
            'ssl',
            'user',
            'auth_source',
            'password_set',
          ],
        },
        result: {
          type: 'object',
          properties: { one: { type: 'number' } },
          required: ['one'],
        },
      },
      required: ['ok', 'connected', 'result'],
      description: 'Runs a DB connectivity check (SELECT 1) and reports host/db.',
    },
  })
  async dbCheck(@Req() req: Request) {
    // NOTE: This endpoint is intentionally reachable even when DB-based auth is
    // broken (e.g., invalid DB password), so it cannot rely on partner_users.
    //
    // If Cognito groups are present, enforce partner_admin+ from claims.
    // If groups are absent, allow any valid JWT (dev ergonomics).
    //
    // We keep `@ApiBearerAuth()` so this never becomes a public unauthenticated endpoint.
    const payload = (req as any).jwtPayload ?? {};
    const groups = payload['cognito:groups'];
    if (Array.isArray(groups) && groups.length > 0) {
      const ok = groups.includes('platform_admin') || groups.includes('partner_admin');
      if (!ok) throw new ForbiddenException('Insufficient role');
    }

    const authSource = process.env.DATABASE_URL ? 'DATABASE_URL' : 'DB_PARTS';
    const passwordSet = (() => {
      if (process.env.DB_PASSWORD && process.env.DB_PASSWORD.length > 0) return true;
      const rawUrl = process.env.DATABASE_URL;
      if (!rawUrl) return false;
      try {
        const url = new URL(rawUrl);
        return typeof url.password === 'string' && url.password.length > 0;
      } catch {
        // Even if this URL is non-parseable, treat it as "set".
        return true;
      }
    })();

    let configuredUser: string | null = process.env.DB_USER ?? null;
    const parsedConfig = this.parseDbConfigFromDatabaseUrl(this.env.get('DATABASE_URL'));

    try {
      // Prefer deriving host/db from the active DB connection itself. This avoids
      // failures when DATABASE_URL is present but contains non-URL-encoded
      // credentials (e.g., special characters in the password).
      const res = await this.db.getPool().query(
        `
          SELECT
            1 as one,
            current_database() as database,
            inet_server_addr()::text as server_addr,
            inet_server_port() as server_port
        `,
      );
      const row = res.rows[0] ?? {};

      // Best-effort: also parse DATABASE_URL for the configured host name (DNS)
      // if it is parseable. If not, fall back to server_addr.
      const configuredHost = parsedConfig.host;
      const configuredPort = parsedConfig.port;
      if (!configuredUser) configuredUser = parsedConfig.user;

      const ssl = !!this.env.get('DATABASE_SSL');
      const serverAddr = typeof row.server_addr === 'string' ? row.server_addr : null;
      const port =
        typeof row.server_port === 'number'
          ? row.server_port
          : typeof configuredPort === 'number'
            ? configuredPort
            : 5432;
      const database = typeof row.database === 'string' ? row.database : 'unknown';
      const host = configuredHost ?? serverAddr ?? 'unknown';

      return {
        ok: true,
        connected: {
          host,
          server_addr: serverAddr,
          port,
          database,
          ssl,
          user: configuredUser,
          auth_source: authSource,
          password_set: passwordSet,
        },
        result: { one: typeof row.one === 'number' ? row.one : 1 },
      };
    } catch (err: any) {
      // Keep the error response stable and avoid returning driver internals.
      const host = parsedConfig.host;
      const port = parsedConfig.port;
      const database = parsedConfig.database;
      if (!configuredUser) configuredUser = parsedConfig.user;
      throw new ServiceUnavailableException({
        message: 'Database unavailable',
        details: {
          connected: {
            host: host ?? 'unknown',
            server_addr: null,
            port: port ?? 5432,
            database: database ?? 'unknown',
            ssl: !!this.env.get('DATABASE_SSL'),
            user: configuredUser,
            auth_source: authSource,
            password_set: passwordSet,
          },
          code: typeof err?.code === 'string' ? err.code : undefined,
        },
      });
    }
  }
}
