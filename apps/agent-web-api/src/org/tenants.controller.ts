import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { Roles } from '../auth/roles.decorator';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { TenantsRepository } from './tenants.repository';
import { CreateTenantDto, UpdateTenantDto } from './dto';
import { randomUUID } from 'crypto';
import { TenantDto, TenantsListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class TenantsController {
  constructor(
    private readonly tenants: TenantsRepository,
    private readonly scope: IScopeService,
  ) {}

  @Roles('partner_editor')
  @Post('partners/:partner_id/tenants')
  @ApiCreatedResponse({ type: TenantDto })
  async createTenant(
    @CurrentUser() user: AuthUser,
    @Param('partner_id') partnerId: string,
    @Body() body: CreateTenantDto,
  ) {
    this.scope.assertPartnerInScope(user, partnerId);
    const created = await this.tenants.create({
      partnerId,
      name: body.name,
      status: body.status ?? null,
      config: body.config ?? null,
      createdBy: user.partner_user_id,
    });
    return {
      id: created.id,
      partner_id: created.partnerId,
      name: created.name,
      status: created.status,
      config: created.config,
    };
  }

  @Get('partners/:partner_id/tenants')
  @ApiOkResponse({ type: TenantsListResponseDto })
  async listTenants(
    @CurrentUser() user: AuthUser,
    @Param('partner_id') partnerId: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    this.scope.assertPartnerInScope(user, partnerId);
    const pageSize = parsePageSize({ pageSizeRaw });
    const c = decodeCursor(cursor);

    const baseWhere: string[] = ['partner_id = $1'];
    const baseParams: any[] = [partnerId];
    let p = 2;

    if (status) {
      baseWhere.push(`status = $${p++}`);
      baseParams.push(status);
    }
    if (q) {
      baseWhere.push(`name ILIKE $${p++}`);
      baseParams.push(`%${q}%`);
    }

    const result = await this.tenants.list({
      partnerId,
      status,
      q,
      pageSize,
      cursorName: typeof c?.sort_key === 'string' ? c.sort_key : null,
      cursorId: typeof c?.id === 'string' ? c.id : null,
    });
    return {
      data: result.data.map((row) => ({
        id: row.id,
        partner_id: row.partnerId,
        name: row.name,
        status: row.status,
        config: row.config,
      })),
      total_count: result.totalCount,
      next_cursor: result.nextCursor
        ? encodeCursor({ sort_key: result.nextCursor.sort_key, id: result.nextCursor.id })
        : null,
    };
  }

  @Get('tenants/:tenant_id')
  @ApiOkResponse({ type: TenantDto })
  async getTenant(@CurrentUser() user: AuthUser, @Param('tenant_id') tenantId: string) {
    await this.scope.assertTenantInScope(user, tenantId);
    const tenant = await this.tenants.getById(tenantId);
    if (!tenant) throw new NotFoundException('Tenant not found');
    return {
      id: tenant.id,
      partner_id: tenant.partnerId,
      name: tenant.name,
      status: tenant.status,
      config: tenant.config,
    };
  }

  @Roles('partner_editor')
  @Patch('tenants/:tenant_id')
  @ApiOkResponse({ type: TenantDto })
  async updateTenant(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Body() body: UpdateTenantDto,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    if (
      body.name === undefined &&
      body.status === undefined &&
      body.config === undefined
    ) {
      return this.getTenant(user, tenantId);
    }
    const updated = await this.tenants.update(
      tenantId,
      {
        name: body.name,
        status: body.status,
        config: body.config,
      },
      user.partner_user_id,
    );
    if (!updated) throw new NotFoundException('Tenant not found');
    return {
      id: updated.id,
      partner_id: updated.partnerId,
      name: updated.name,
      status: updated.status,
      config: updated.config,
    };
  }
}
