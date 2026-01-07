import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { InstalledSoftwareRepository } from './installed-software.repository';
import { InstalledSoftwareDeviceAppsListResponseDto } from './responses.dto';

type InstalledSoftwareCursor = {
  last_seen_epoch_ms: number;
  device_id: string;
  app_key: string;
};

function parseInstalledSoftwareCursor(cursor?: string): InstalledSoftwareCursor | null {
  const c = decodeCursor(cursor);
  if (!c || typeof c.sort_key !== 'object' || !c.sort_key) return null;
  const sk: any = c.sort_key;
  if (typeof sk.last_seen_epoch_ms !== 'number') return null;
  if (typeof sk.device_id !== 'string') return null;
  if (typeof sk.app_key !== 'string') return null;
  return {
    last_seen_epoch_ms: sk.last_seen_epoch_ms,
    device_id: sk.device_id,
    app_key: sk.app_key,
  };
}

@ApiTags('installed-software')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('internal/v1')
export class InstalledSoftwareController {
  constructor(
    private readonly scope: ScopeService,
    private readonly repo: InstalledSoftwareRepository,
  ) {}

  @Get('tenants/:tenant_id/devices/installed-software/apps')
  @ApiOkResponse({ type: InstalledSoftwareDeviceAppsListResponseDto })
  async listInstalledSoftwareDeviceApps(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('device_id') deviceId?: string,
    @Query('app_key') appKey?: string,
    @Query('status') status?: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });

    const baseWhere: string[] = ['tenant_id = $1'];
    const baseParams: any[] = [tenantId];
    let p = 2;

    if (deviceId) {
      baseWhere.push(`device_id = $${p++}`);
      baseParams.push(deviceId);
    }
    if (appKey) {
      baseWhere.push(`app_key = $${p++}`);
      baseParams.push(appKey);
    }
    if (status) {
      baseWhere.push(`status = $${p++}`);
      baseParams.push(status);
    }

    const countRes = await this.repo.getPool().query(
      `
        SELECT COUNT(1)::int AS total_count
        FROM ${this.repo.installedSoftwareDeviceAppsTable}
        WHERE ${baseWhere.join(' AND ')}
      `,
      baseParams,
    );
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const where: string[] = [...baseWhere];
    const params: any[] = [...baseParams];
    p = params.length + 1;

    const c = parseInstalledSoftwareCursor(cursor);
    if (c) {
      where.push(
        `(
          COALESCE(EXTRACT(EPOCH FROM last_seen_at_utc) * 1000, 0) < $${p++}
          OR (
            COALESCE(EXTRACT(EPOCH FROM last_seen_at_utc) * 1000, 0) = $${p++}
            AND (device_id > $${p++} OR (device_id = $${p++} AND COALESCE(app_key, '') > $${p++}))
          )
        )`,
      );
      params.push(c.last_seen_epoch_ms, c.last_seen_epoch_ms, c.device_id, c.device_id, c.app_key);
    }

    const sql = `
      SELECT
        tenant_id,
        device_id,
        app_name,
        app_key,
        app_version,
        publisher,
        source,
        bundle_id,
        product_code,
        user_keys,
        status,
        devices_installed_count,
        last_observed_at_utc,
        first_seen_at_utc,
        last_seen_at_utc,
        removed_at_utc,
        last_ingest_date,
        last_source_upload_id,
        COALESCE(EXTRACT(EPOCH FROM last_seen_at_utc) * 1000, 0) AS last_seen_epoch_ms
      FROM ${this.repo.installedSoftwareDeviceAppsTable}
      WHERE ${where.join(' AND ')}
      ORDER BY last_seen_epoch_ms DESC, device_id ASC, app_key ASC
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({
            sort_key: {
              last_seen_epoch_ms: Number(data[data.length - 1].last_seen_epoch_ms),
              device_id: String(data[data.length - 1].device_id),
              app_key: String(data[data.length - 1].app_key ?? ''),
            },
            id: `${data[data.length - 1].device_id}:${data[data.length - 1].app_key ?? ''}`,
          })
        : null;

    return { data, total_count: totalCount, next_cursor: nextCursor };
  }
}
