import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { DevicesRepository } from '../devices/devices.repository';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { SettingsRepository } from './settings.repository';

@ApiTags('settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('internal/v1')
export class SettingsController {
  constructor(
    private readonly scope: ScopeService,
    private readonly devices: DevicesRepository,
    private readonly repo: SettingsRepository,
  ) {}

  @Get('tenants/:tenant_id/devices/information')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
      description: 'Latest device information snapshot row per device (tenant-wide).',
    },
  })
  async getAllDeviceInformation(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    const c = decodeCursor(cursor);
    const deviceCursor = typeof c?.id === 'string' ? (c.id as string) : null;

    const where: string[] = ['tenant_id = $1'];
    const params: any[] = [tenantId];
    let p = 2;
    if (deviceCursor) {
      where.push(`device_id > $${p++}`);
      params.push(deviceCursor);
    }

    const sql = `
      SELECT DISTINCT ON (device_id)
        *
      FROM ${this.repo.deviceInformationTable}
      WHERE ${where.join(' AND ')}
      ORDER BY device_id ASC, updated_at_utc DESC NULLS LAST
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const countRes = await this.repo
      .getPool()
      .query(
        `SELECT COUNT(DISTINCT device_id)::int AS total_count FROM ${this.repo.deviceInformationTable} WHERE tenant_id = $1`,
        [tenantId],
      );
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({ sort_key: null, id: data[data.length - 1].device_id })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
  }

  @Get('tenants/:tenant_id/devices/:device_id/information')
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: true,
      description: 'Latest device information snapshot row.',
    },
  })
  async getDeviceInformation(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('device_id') deviceId: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    await this.devices.assertDeviceInTenant(tenantId, deviceId);
    const sql = `
      SELECT *
      FROM ${this.repo.deviceInformationTable}
      WHERE tenant_id = $1 AND device_id = $2
      ORDER BY updated_at_utc DESC NULLS LAST
      LIMIT 1
    `;
    const res = await this.repo.getPool().query(sql, [tenantId, deviceId]);
    if (res.rows.length === 0) throw new NotFoundException('Device information not found');
    return res.rows[0];
  }

  @Get('tenants/:tenant_id/devices/information/history')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
      description:
        'Tenant-wide device information history. Intended for bounded ranges and pagination (e.g., exports).',
    },
  })
  async getAllDeviceInformationHistory(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('updated_from_utc') updatedFromUtc?: string,
    @Query('updated_to_utc') updatedToUtc?: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    if (!updatedFromUtc || !updatedToUtc) {
      throw new BadRequestException('updated_from_utc and updated_to_utc are required');
    }

    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    const c = decodeCursor(cursor);
    const cursorKey = typeof c?.id === 'string' ? (c.id as string) : null;

    // Cursor is a compound string: "<device_id>|<updated_at_utc_iso>".
    let cursorDeviceId: string | null = null;
    let cursorUpdatedAtIso: string | null = null;
    if (cursorKey && cursorKey.includes('|')) {
      const [d, ts] = cursorKey.split('|');
      cursorDeviceId = d || null;
      cursorUpdatedAtIso = ts || null;
    }

    const where: string[] = [
      'tenant_id = $1',
      'updated_at_utc >= $2::timestamptz',
      'updated_at_utc <= $3::timestamptz',
    ];
    const params: any[] = [tenantId, updatedFromUtc, updatedToUtc];
    let p = 4;
    if (cursorDeviceId && cursorUpdatedAtIso) {
      where.push(`(device_id, updated_at_utc) > ($${p++}::text, $${p++}::timestamptz)`);
      params.push(cursorDeviceId, cursorUpdatedAtIso);
    }

    const sql = `
      SELECT *
      FROM ${this.repo.deviceInformationTable}
      WHERE ${where.join(' AND ')}
      ORDER BY device_id ASC, updated_at_utc ASC
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const countRes = await this.repo.getPool().query(
      `
        SELECT COUNT(1)::int AS total_count
        FROM ${this.repo.deviceInformationTable}
        WHERE tenant_id = $1
          AND updated_at_utc >= $2::timestamptz
          AND updated_at_utc <= $3::timestamptz
      `,
      [tenantId, updatedFromUtc, updatedToUtc],
    );
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const next =
      hasMore && data.length > 0
        ? encodeCursor({
            sort_key: null,
            id: `${data[data.length - 1].device_id}|${data[data.length - 1].updated_at_utc}`,
          })
        : null;
    return { data, total_count: totalCount, next_cursor: next };
  }

  @Get('tenants/:tenant_id/devices/:device_id/information/history')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
      description: 'Device information snapshots over time.',
    },
  })
  async getDeviceInformationHistory(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('device_id') deviceId: string,
    @Query('updated_from_utc') updatedFromUtc?: string,
    @Query('updated_to_utc') updatedToUtc?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    await this.devices.assertDeviceInTenant(tenantId, deviceId);
    const where: string[] = ['tenant_id = $1', 'device_id = $2'];
    const params: any[] = [tenantId, deviceId];
    let p = 3;
    if (updatedFromUtc) {
      where.push(`updated_at_utc >= $${p++}::timestamptz`);
      params.push(updatedFromUtc);
    }
    if (updatedToUtc) {
      where.push(`updated_at_utc <= $${p++}::timestamptz`);
      params.push(updatedToUtc);
    }
    const sql = `
      SELECT *
      FROM ${this.repo.deviceInformationTable}
      WHERE ${where.join(' AND ')}
      ORDER BY updated_at_utc DESC NULLS LAST
    `;
    const res = await this.repo.getPool().query(sql, params);
    return { data: res.rows, total_count: res.rows.length, next_cursor: null };
  }

  @Get('tenants/:tenant_id/devices/:device_id/settings')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
    },
  })
  async getDeviceSettings(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('device_id') deviceId: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    await this.devices.assertDeviceInTenant(tenantId, deviceId);
    const sql = `
      SELECT *
      FROM ${this.repo.deviceSettingsDailyTable}
      WHERE tenant_id = $1 AND device_id = $2
      ORDER BY day_local DESC, observed_at_utc DESC NULLS LAST
      LIMIT 1
    `;
    const res = await this.repo.getPool().query(sql, [tenantId, deviceId]);
    return { data: res.rows, total_count: res.rows.length, next_cursor: null };
  }

  @Get('tenants/:tenant_id/devices/:device_id/settings/history')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
      description: 'Device settings daily history (time-series).',
    },
  })
  async getDeviceSettingsHistory(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('device_id') deviceId: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    await this.devices.assertDeviceInTenant(tenantId, deviceId);
    const where: string[] = ['tenant_id = $1', 'device_id = $2'];
    const params: any[] = [tenantId, deviceId];
    let p = 3;
    if (dateFrom) {
      where.push(`day_local >= $${p++}::date`);
      params.push(dateFrom);
    }
    if (dateTo) {
      where.push(`day_local <= $${p++}::date`);
      params.push(dateTo);
    }
    const sql = `
      SELECT *
      FROM ${this.repo.deviceSettingsDailyTable}
      WHERE ${where.join(' AND ')}
      ORDER BY day_local ASC
    `;
    const res = await this.repo.getPool().query(sql, params);
    return { data: res.rows, total_count: res.rows.length, next_cursor: null };
  }

  @Get('tenants/:tenant_id/devices/settings')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
    },
  })
  async getDevicesLatestSettings(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
    // example filters; pass-through as column filters if present
    @Query('disk_encryption') diskEncryption?: string,
    @Query('firewall') firewall?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    const c = decodeCursor(cursor);
    const deviceCursor = typeof c?.id === 'string' ? (c.id as string) : null;

    const baseWhere: string[] = ['tenant_id = $1'];
    const baseParams: any[] = [tenantId];
    let p = 2;
    if (diskEncryption) {
      baseWhere.push(`disk_encryption = $${p++}`);
      baseParams.push(diskEncryption);
    }
    if (firewall) {
      baseWhere.push(`firewall = $${p++}`);
      baseParams.push(firewall);
    }

    const countRes = await this.repo.getPool().query(
      `
        SELECT COUNT(DISTINCT device_id)::int AS total_count
        FROM ${this.repo.deviceSettingsDailyTable}
        WHERE ${baseWhere.join(' AND ')}
      `,
      baseParams,
    );
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const where: string[] = [...baseWhere];
    const params: any[] = [...baseParams];
    p = params.length + 1;
    if (deviceCursor) {
      where.push(`device_id > $${p++}`);
      params.push(deviceCursor);
    }

    const sql = `
      SELECT DISTINCT ON (device_id)
        *
      FROM ${this.repo.deviceSettingsDailyTable}
      WHERE ${where.join(' AND ')}
      ORDER BY device_id ASC, day_local DESC, observed_at_utc DESC NULLS LAST
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({ sort_key: null, id: data[data.length - 1].device_id })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
  }

  // Back-compat alias (older clients used /devices/settings/latest).
  @Get('tenants/:tenant_id/devices/settings/latest')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
      description: 'Deprecated. Use /v1/tenants/:tenant_id/devices/settings.',
    },
  })
  async getDevicesLatestSettingsLegacy(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
    @Query('disk_encryption') diskEncryption?: string,
    @Query('firewall') firewall?: string,
  ) {
    return this.getDevicesLatestSettings(user, tenantId, pageSizeRaw, limitRaw, cursor, diskEncryption, firewall);
  }

  @Get('tenants/:tenant_id/devices/settings/history')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
      description:
        'Tenant-wide device settings history. Intended for bounded date ranges and pagination (e.g., exports).',
    },
  })
  async getDevicesSettingsHistory(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    if (!dateFrom || !dateTo) {
      // Keep this endpoint bounded; per-device history does not require date range.
      throw new BadRequestException('date_from and date_to are required');
    }
    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    const c = decodeCursor(cursor);
    const cursorKey = typeof c?.id === 'string' ? (c.id as string) : null;

    // Cursor is a simple compound string: "<device_id>|<day_local>".
    let cursorDeviceId: string | null = null;
    let cursorDayLocal: string | null = null;
    if (cursorKey && cursorKey.includes('|')) {
      const [d, day] = cursorKey.split('|');
      cursorDeviceId = d || null;
      cursorDayLocal = day || null;
    }

    const where: string[] = [
      'tenant_id = $1',
      'day_local >= $2::date',
      'day_local <= $3::date',
    ];
    const params: any[] = [tenantId, dateFrom, dateTo];
    let p = 4;
    if (cursorDeviceId && cursorDayLocal) {
      where.push(`(device_id, day_local) > ($${p++}::text, $${p++}::date)`);
      params.push(cursorDeviceId, cursorDayLocal);
    }

    const sql = `
      SELECT *
      FROM ${this.repo.deviceSettingsDailyTable}
      WHERE ${where.join(' AND ')}
      ORDER BY device_id ASC, day_local ASC
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const countRes = await this.repo.getPool().query(
      `
        SELECT COUNT(1)::int AS total_count
        FROM ${this.repo.deviceSettingsDailyTable}
        WHERE tenant_id = $1
          AND day_local >= $2::date
          AND day_local <= $3::date
      `,
      [tenantId, dateFrom, dateTo],
    );
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const next =
      hasMore && data.length > 0
        ? encodeCursor({
            sort_key: null,
            id: `${data[data.length - 1].device_id}|${data[data.length - 1].day_local}`,
          })
        : null;
    return { data, total_count: totalCount, next_cursor: next };
  }

  @Get('tenants/:tenant_id/devices/:device_id/users/:user_key/settings')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
    },
  })
  async getUserSettingsOnDevice(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('device_id') deviceId: string,
    @Param('user_key') userKey: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
    @Query('latest') latestRaw?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    await this.devices.assertDeviceInTenant(tenantId, deviceId);
    const latest = latestRaw === 'true';
    if (latest) {
      const sql = `
        SELECT *
        FROM ${this.repo.userSettingsDailyTable}
        WHERE tenant_id = $1 AND device_id = $2 AND user_key = $3
        ORDER BY day_local DESC, observed_at_utc DESC NULLS LAST
        LIMIT 1
      `;
      const res = await this.repo.getPool().query(sql, [tenantId, deviceId, userKey]);
      return { data: res.rows, total_count: res.rows.length, next_cursor: null };
    }
    const where: string[] = ['tenant_id = $1', 'device_id = $2', 'user_key = $3'];
    const params: any[] = [tenantId, deviceId, userKey];
    let p = 4;
    if (dateFrom) {
      where.push(`day_local >= $${p++}::date`);
      params.push(dateFrom);
    }
    if (dateTo) {
      where.push(`day_local <= $${p++}::date`);
      params.push(dateTo);
    }
    const sql = `
      SELECT *
      FROM ${this.repo.userSettingsDailyTable}
      WHERE ${where.join(' AND ')}
      ORDER BY day_local ASC
    `;
    const res = await this.repo.getPool().query(sql, params);
    return { data: res.rows, total_count: res.rows.length, next_cursor: null };
  }

  @Get('tenants/:tenant_id/users/:user_key/settings')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
    },
  })
  async getUserSettingsAcrossDevices(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('user_key') userKey: string,
    @Query('latest') latestRaw?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const latest = latestRaw === 'true';
    if (latest) {
      const sql = `
        SELECT DISTINCT ON (device_id)
          *
        FROM ${this.repo.userSettingsDailyTable}
        WHERE tenant_id = $1 AND user_key = $2
        ORDER BY device_id ASC, day_local DESC, observed_at_utc DESC NULLS LAST
      `;
      const res = await this.repo.getPool().query(sql, [tenantId, userKey]);
      return { data: res.rows, total_count: res.rows.length, next_cursor: null };
    }
    const sql = `
      SELECT *
      FROM ${this.repo.userSettingsDailyTable}
      WHERE tenant_id = $1 AND user_key = $2
      ORDER BY day_local ASC, device_id ASC
    `;
    const res = await this.repo.getPool().query(sql, [tenantId, userKey]);
    return { data: res.rows, total_count: res.rows.length, next_cursor: null };
  }

  @Get('tenants/:tenant_id/users/settings/latest')
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object', additionalProperties: true } },
        total_count: { type: 'number' },
        next_cursor: { type: 'string', nullable: true },
      },
      required: ['data', 'total_count', 'next_cursor'],
    },
  })
  async getUsersLatestSettings(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    const c = decodeCursor(cursor);
    const userCursor = typeof c?.id === 'string' ? (c.id as string) : null;

    const where: string[] = ['tenant_id = $1'];
    const params: any[] = [tenantId];
    let p = 2;
    if (userCursor) {
      where.push(`user_key > $${p++}`);
      params.push(userCursor);
    }
    const sql = `
      SELECT DISTINCT ON (user_key, device_id)
        *
      FROM ${this.repo.userSettingsDailyTable}
      WHERE ${where.join(' AND ')}
      ORDER BY user_key ASC, device_id ASC, day_local DESC, observed_at_utc DESC NULLS LAST
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const countRes = await this.repo
      .getPool()
      .query(
        `SELECT COUNT(DISTINCT user_key)::int AS total_count FROM ${this.repo.userSettingsDailyTable} WHERE tenant_id = $1`,
        [tenantId],
      );
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({ sort_key: null, id: data[data.length - 1].user_key })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
  }
}
