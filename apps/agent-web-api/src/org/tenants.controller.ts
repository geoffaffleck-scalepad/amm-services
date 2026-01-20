import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import type { AuthUser } from '../auth/types';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { parsePageSize } from '../shared/pagination-query';
import { ITenantsRepository } from './tenants.repository.interface';
import { TenantDto, TenantsListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class TenantsController {
  constructor(
    private readonly tenants: ITenantsRepository,
    private readonly scope: IScopeService,
    private readonly pagination: IPaginationHelper,
  ) {}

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
    const c = this.pagination.decodeCursor(cursor);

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
        ? this.pagination.encodeCursor({ sort_key: result.nextCursor.sort_key, id: result.nextCursor.id })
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

}
