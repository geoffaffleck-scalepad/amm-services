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
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { OrgRepository } from './org.repository';
import { CreateTenantDto, UpdateTenantDto } from './dto';
import { randomUUID } from 'crypto';
import { TenantDto, TenantsListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('internal/v1')
export class TenantsController {
  constructor(
    private readonly org: OrgRepository,
    private readonly scope: ScopeService,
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
    const id = randomUUID();
    const sql = `
      INSERT INTO ${this.org.tenantsTable} (
        id, partner_id, name, status, config, created_by, updated_by
      )
      VALUES ($1, $2, $3, COALESCE($4, 'active'), COALESCE($5, '{}'::jsonb), $6, $6)
      RETURNING id, partner_id, name, status, config
    `;
    const res = await this.org
      .getPool()
      .query(sql, [
        id,
        partnerId,
        body.name,
        body.status ?? null,
        body.config ?? null,
        user.partner_user_id,
      ]);
    return res.rows[0];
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

    const baseWhereSql = `WHERE ${baseWhere.join(' AND ')}`;
    const countRes = await this.org
      .getPool()
      .query(`SELECT COUNT(1)::int AS total_count FROM ${this.org.tenantsTable} ${baseWhereSql}`, baseParams);
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const where: string[] = [...baseWhere];
    const params: any[] = [...baseParams];
    p = params.length + 1;
    if (c) {
      where.push(`(name, id) > ($${p++}, $${p++})`);
      params.push(c.sort_key, c.id);
    }

    const sql = `
      SELECT id, partner_id, name, status, config
      FROM ${this.org.tenantsTable}
      WHERE ${where.join(' AND ')}
      ORDER BY name ASC, id ASC
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const res = await this.org.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({ sort_key: data[data.length - 1].name, id: data[data.length - 1].id })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
  }

  @Get('tenants/:tenant_id')
  @ApiOkResponse({ type: TenantDto })
  async getTenant(@CurrentUser() user: AuthUser, @Param('tenant_id') tenantId: string) {
    await this.scope.assertTenantInScope(user, tenantId);
    const sql = `
      SELECT id, partner_id, name, status, config
      FROM ${this.org.tenantsTable}
      WHERE id = $1
      LIMIT 1
    `;
    const res = await this.org.getPool().query(sql, [tenantId]);
    if (res.rows.length === 0) throw new NotFoundException('Tenant not found');
    return res.rows[0];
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
    const sets: string[] = [];
    const params: any[] = [];
    let p = 1;
    if (body.name !== undefined) {
      sets.push(`name = $${p++}`);
      params.push(body.name);
    }
    if (body.status !== undefined) {
      sets.push(`status = $${p++}`);
      params.push(body.status);
    }
    if (body.config !== undefined) {
      sets.push(`config = $${p++}::jsonb`);
      params.push(JSON.stringify(body.config));
    }
    if (sets.length === 0) return this.getTenant(user, tenantId);
    sets.push(`updated_by = $${p++}`);
    sets.push(`updated_at = NOW()`);
    params.push(user.partner_user_id);

    params.push(tenantId);
    const sql = `
      UPDATE ${this.org.tenantsTable}
      SET ${sets.join(', ')}
      WHERE id = $${p++}
      RETURNING id, partner_id, name, status, config
    `;
    const res = await this.org.getPool().query(sql, params);
    if (res.rows.length === 0) throw new NotFoundException('Tenant not found');
    return res.rows[0];
  }
}
