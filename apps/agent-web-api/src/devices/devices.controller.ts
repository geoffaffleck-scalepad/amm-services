import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { DevicesRepository } from './devices.repository';
import { DeviceDto, DevicesListResponseDto } from './responses.dto';

@ApiTags('devices')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, RolesGuard)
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

    const result = await this.devices.listDevices({
      tenantId,
      status,
      osName: osFamily ?? os ?? undefined,
      agentVersion,
      lastSeenFrom,
      lastSeenTo,
      pageSize,
      cursorEpoch,
      cursorDeviceId,
    });

    const data = result.data.map((row) => ({
      device_id: row.id,
      tenant_id: row.tenantId,
      partner_id: row.partnerId,
      unique_key: row.uniqueKey,
      name: row.name,
      status: row.status,
      installed_at_utc: row.installedAtUtc,
      last_seen_at_utc: row.lastSeenAtUtc,
      os_name: row.osName,
      os_version: row.osVersion,
      manufacturer: row.manufacturer,
      model: row.model,
      ram: row.ram ? Number(row.ram) : null,
      cpu_cores: row.cpuCores,
      cpu_model: row.cpuModel,
      chrome_version: row.chromeVersion,
      edge_version: row.edgeVersion,
      firefox_version: row.firefoxVersion,
      agent_version: row.agentVersion,
    }));

    const nextCursor =
      result.nextCursor &&
      encodeCursor({
        sort_key: result.nextCursor.sort_key,
        id: result.nextCursor.id,
      });

    return { data, total_count: result.totalCount, next_cursor: nextCursor ?? null };
  }

  @Get('tenants/:tenant_id/devices/:device_id')
  @ApiOkResponse({ type: DeviceDto })
  async getDevice(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('device_id') deviceId: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const device = await this.devices.getByTenantAndId(tenantId, deviceId);
    if (!device) throw new NotFoundException('Device not found');
    return {
      device_id: device.id,
      tenant_id: device.tenantId,
      partner_id: device.partnerId,
      unique_key: device.uniqueKey,
      name: device.name,
      status: device.status,
      installed_at_utc: device.installedAtUtc,
      last_seen_at_utc: device.lastSeenAtUtc,
      os_name: device.osName,
      os_version: device.osVersion,
      manufacturer: device.manufacturer,
      model: device.model,
      ram: device.ram ? Number(device.ram) : null,
      cpu_cores: device.cpuCores,
      cpu_model: device.cpuModel,
      chrome_version: device.chromeVersion,
      edge_version: device.edgeVersion,
      firefox_version: device.firefoxVersion,
      agent_version: device.agentVersion,
    };
  }
}
