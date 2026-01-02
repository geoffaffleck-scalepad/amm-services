import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { DevicesRepository } from './devices.repository';
import { DeviceDto, DevicesListResponseDto } from './responses.dto';

@ApiTags('devices')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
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
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const limit = Math.min(Math.max(limitRaw ? Number(limitRaw) : 50, 1), 200);
    const c = decodeCursor(cursor);
    const cursorEpoch = typeof c?.sort_key === 'number' ? (c.sort_key as number) : null;
    const cursorDeviceId = typeof c?.id === 'string' ? (c.id as string) : null;

    const where: string[] = [];
    const params: any[] = [tenantId];
    let p = 2;

    if (status) {
      where.push(`status = $${p++}`);
      params.push(status);
    }
    if (os) {
      // `os` is treated as an alias for `os_family` since device_information
      // uses os_family/os_version rather than a separate `os` column.
      where.push(`os_family = $${p++}`);
      params.push(os);
    }
    if (osFamily) {
      where.push(`os_family = $${p++}`);
      params.push(osFamily);
    }
    if (agentVersion) {
      where.push(`agent_version = $${p++}`);
      params.push(agentVersion);
    }
    if (lastSeenFrom) {
      where.push(`last_seen_at_utc >= $${p++}::timestamptz`);
      params.push(lastSeenFrom);
    }
    if (lastSeenTo) {
      where.push(`last_seen_at_utc <= $${p++}::timestamptz`);
      params.push(lastSeenTo);
    }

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
      WITH latest AS (
        SELECT DISTINCT ON (device_id)
          device_id,
          os_family AS os,
          os_version,
          os_family,
          tenant_id,
          partner_id,
          hostname,
          os_build,
          architecture,
          manufacturer,
          model,
          cpu_model,
          cpu_logical_cores,
          ram_total_mb,
          details,
          updated_at_utc,
          ingest_date,
          source_upload_id,
          details->>'client_device_id' AS client_device_id,
          details->>'agent_version' AS agent_version,
          details->>'installed_at_utc' AS installed_at_utc,
          updated_at_utc AS last_seen_at_utc,
          details->>'status' AS status
        FROM ${this.devices.deviceInformationTable}
        WHERE tenant_id = $1
        ORDER BY device_id ASC, updated_at_utc DESC NULLS LAST
      )
      SELECT
        device_id,
        client_device_id,
        os,
        os_version,
        os_family,
        tenant_id,
        partner_id,
        hostname,
        os_build,
        architecture,
        manufacturer,
        model,
        cpu_model,
        cpu_logical_cores,
        ram_total_mb,
        details,
        updated_at_utc,
        ingest_date,
        source_upload_id,
        agent_version,
        installed_at_utc,
        last_seen_at_utc,
        status,
        COALESCE(EXTRACT(EPOCH FROM last_seen_at_utc) * 1000, 0) AS last_seen_epoch_ms
      FROM latest
      ${whereSql}
      ORDER BY last_seen_epoch_ms DESC, device_id ASC
      LIMIT $${p++}
    `;
    params.push(limit + 1);

    const res = await this.devices.getPool().query(sql, params);
    const hasMore = res.rows.length > limit;
    const items = hasMore ? res.rows.slice(0, limit) : res.rows;
    const nextCursor =
      hasMore && items.length > 0
        ? encodeCursor({
            sort_key: Number(items[items.length - 1].last_seen_epoch_ms),
            id: items[items.length - 1].device_id,
          })
        : null;
    return { items, next_cursor: nextCursor, has_more: hasMore };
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
        device_id,
        os_family AS os,
        os_version,
        os_family,
        tenant_id,
        partner_id,
        hostname,
        os_build,
        architecture,
        manufacturer,
        model,
        cpu_model,
        cpu_logical_cores,
        ram_total_mb,
        details,
        updated_at_utc,
        ingest_date,
        source_upload_id,
        details->>'client_device_id' AS client_device_id,
        details->>'agent_version' AS agent_version,
        details->>'installed_at_utc' AS installed_at_utc,
        updated_at_utc AS last_seen_at_utc,
        details->>'status' AS status
      FROM ${this.devices.deviceInformationTable}
      WHERE tenant_id = $1 AND device_id = $2
      ORDER BY updated_at_utc DESC NULLS LAST
      LIMIT 1
    `;
    const res = await this.devices.getPool().query(sql, [tenantId, deviceId]);
    if (res.rows.length === 0) throw new NotFoundException('Device not found');
    return res.rows[0];
  }
}
