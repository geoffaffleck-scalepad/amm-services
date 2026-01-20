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
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import type { AuthUser } from '../auth/types';
import { IDevicesRepository } from '../devices/devices.repository.interface';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { parsePageSize } from '../shared/pagination-query';

@ApiTags('settings')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class SettingsController {
  constructor(
    private readonly scope: IScopeService,
    private readonly devices: IDevicesRepository,
    private readonly pagination: IPaginationHelper,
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
    const c = this.pagination.decodeCursor(cursor);
    const deviceCursor = typeof c?.id === 'string' ? (c.id as string) : null;

    const result = await this.devices.listAllByTenant({
      tenantId,
      pageSize,
      cursorId: deviceCursor ?? null,
    });
    const nextCursor =
      result.nextCursor &&
      this.pagination.encodeCursor({ sort_key: null, id: result.nextCursor.id });
    return { data: result.data, total_count: result.totalCount, next_cursor: nextCursor ?? null };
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
    const device = await this.devices.getByTenantAndId(tenantId, deviceId);
    if (!device) throw new NotFoundException('Device information not found');
    return device;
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
    const c = this.pagination.decodeCursor(cursor);
    const cursorKey = typeof c?.id === 'string' ? (c.id as string) : null;

    // Cursor is a compound string: "<device_id>|<updated_at_iso>".
    let cursorDeviceId: string | null = null;
    let cursorUpdatedAtIso: string | null = null;
    if (cursorKey && cursorKey.includes('|')) {
      const [d, ts] = cursorKey.split('|');
      cursorDeviceId = d || null;
      cursorUpdatedAtIso = ts || null;
    }

    const result = await this.devices.listUpdatedBetween({
      tenantId,
      updatedFrom: updatedFromUtc,
      updatedTo: updatedToUtc,
      pageSize,
      cursor: cursorDeviceId && cursorUpdatedAtIso
        ? { id: cursorDeviceId, updatedAt: cursorUpdatedAtIso }
        : null,
    });
    const next =
      result.nextCursor &&
      this.pagination.encodeCursor({
        sort_key: null,
        id: `${result.nextCursor.id}|${result.nextCursor.updatedAt}`,
      });
    return { data: result.data, total_count: result.totalCount, next_cursor: next ?? null };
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
    const data = await this.devices.listDeviceUpdatedBetween({
      tenantId,
      deviceId,
      updatedFrom: updatedFromUtc,
      updatedTo: updatedToUtc,
    });
    return { data, total_count: data.length, next_cursor: null };
  }
}
