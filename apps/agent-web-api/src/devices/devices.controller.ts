import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { DevicesRepository } from './devices.repository';
import { DeviceDto, DevicesListResponseDto } from './responses.dto';

@ApiTags('devices')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('internal/v1')
export class DevicesController {
  constructor(
    private readonly devices: DevicesRepository,
    private readonly scope: ScopeService,
  ) {}

  @Get('tenants/:tenant_id/devices')
  @ApiOkResponse({ type: DevicesListResponseDto })
	  async listDevices(
	    @CurrentUser() user: AuthUser,
	    @Param('tenant_id') tenantId: string,
	    @Query('status') status?: string,
	    @Query('os') os?: string,
	    @Query('os_family') osFamily?: string,
	    @Query('agent_version') agentVersion?: string,
	    @Query('last_seen_from_utc') lastSeenFrom?: string,
	    @Query('last_seen_to_utc') lastSeenTo?: string,
	    @Query('page_size') pageSizeRaw?: string,
	    @Query('cursor') cursor?: string,
	  ) {
	    await this.scope.assertTenantInScope(user, tenantId);
	    const pageSize = parsePageSize({ pageSizeRaw });
	    const c = decodeCursor(cursor);
	    const cursorEpoch = typeof c?.sort_key === 'number' ? (c.sort_key as number) : null;
	    const cursorDeviceId = typeof c?.id === 'string' ? (c.id as string) : null;

    const baseWhere: string[] = ['tenant_id = $1'];
    const baseParams: any[] = [tenantId];
    let p = 2;

    if (status) {
      baseWhere.push(`status = $${p++}`);
      baseParams.push(status);
    }
    if (os) {
      // Treat `os` as an alias for os_name.
      baseWhere.push(`os_name = $${p++}`);
      baseParams.push(os);
    }
    if (osFamily) {
      baseWhere.push(`os_name = $${p++}`);
      baseParams.push(osFamily);
    }
    if (agentVersion) {
      baseWhere.push(`agent_version = $${p++}`);
      baseParams.push(agentVersion);
    }
    if (lastSeenFrom) {
      baseWhere.push(`last_seen_at_utc >= $${p++}::timestamptz`);
      baseParams.push(lastSeenFrom);
    }
    if (lastSeenTo) {
      baseWhere.push(`last_seen_at_utc <= $${p++}::timestamptz`);
      baseParams.push(lastSeenTo);
    }

    const baseWhereSql = baseWhere.length > 0 ? `WHERE ${baseWhere.join(' AND ')}` : '';
    const countSql = `
      SELECT COUNT(1)::int AS total_count
      FROM ${this.devices.devicesTable}
      ${baseWhereSql}
    `;
    const countRes = await this.devices.getPool().query(countSql, baseParams);
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const where: string[] = [...baseWhere];
    const params: any[] = [...baseParams];
    p = params.length + 1;

    // Keyset pagination on (last_seen_epoch desc, id asc).
    if (cursorEpoch !== null && cursorDeviceId) {
      where.push(
        `(
          COALESCE(EXTRACT(EPOCH FROM last_seen_at_utc) * 1000, 0) < $${p++}
          OR (
            COALESCE(EXTRACT(EPOCH FROM last_seen_at_utc) * 1000, 0) = $${p++}
            AND device_id > $${p++}
          )
        )`,
      );
      params.push(cursorEpoch, cursorEpoch, cursorDeviceId);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const sql = `
      SELECT
        id AS device_id,
        tenant_id,
        partner_id,
        unique_key,
        name,
        status,
        installed_at_utc,
        last_seen_at_utc,
        os_name,
        os_version,
        manufacturer,
        model,
        ram,
        cpu_cores,
        cpu_model,
        chrome_version,
        edge_version,
        firefox_version,
        agent_version,
        COALESCE(EXTRACT(EPOCH FROM last_seen_at_utc) * 1000, 0) AS last_seen_epoch_ms
      FROM ${this.devices.devicesTable}
      ${whereSql}
      ORDER BY last_seen_epoch_ms DESC, id ASC
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const res = await this.devices.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({
            sort_key: Number(data[data.length - 1].last_seen_epoch_ms),
            id: data[data.length - 1].device_id,
          })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
  }

  @Get('tenants/:tenant_id/devices/:device_id')
  @ApiOkResponse({ type: DeviceDto })
  async getDevice(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('device_id') deviceId: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const sql = `
      SELECT
        id AS device_id,
        tenant_id,
        partner_id,
        unique_key,
        name,
        status,
        installed_at_utc,
        last_seen_at_utc,
        os_name,
        os_version,
        manufacturer,
        model,
        ram,
        cpu_cores,
        cpu_model,
        chrome_version,
        edge_version,
        firefox_version,
        agent_version
      FROM ${this.devices.devicesTable}
      WHERE tenant_id = $1 AND id = $2
      LIMIT 1
    `;
    const res = await this.devices.getPool().query(sql, [tenantId, deviceId]);
    if (res.rows.length === 0) throw new NotFoundException('Device not found');
    return res.rows[0];
  }
}
