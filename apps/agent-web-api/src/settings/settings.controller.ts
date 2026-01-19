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
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const pageSize = parsePageSize({ pageSizeRaw });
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
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    if (!updatedFromUtc || !updatedToUtc) {
      throw new BadRequestException('updated_from_utc and updated_to_utc are required');
    }

    const pageSize = parsePageSize({ pageSizeRaw });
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
}
