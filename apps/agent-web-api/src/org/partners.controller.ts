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

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { OrgRepository } from './org.repository';
import { CreatePartnerDto, UpdatePartnerDto } from './dto';
import { randomUUID } from 'crypto';
import { PartnerDto, PartnersListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('internal/v1/partners')
export class PartnersController {
  constructor(private readonly org: OrgRepository) {}

  @Roles('platform_admin')
  @Post()
  @ApiCreatedResponse({ type: PartnerDto })
  async createPartner(@CurrentUser() user: AuthUser, @Body() body: CreatePartnerDto) {
    const id = randomUUID();
    const sql = `
      INSERT INTO ${this.org.partnersTable} (id, name, status, created_by, updated_by)
      VALUES ($1, $2, COALESCE($3, 'active'), $4, $4)
      RETURNING id, name, status
    `;
    const res = await this.org
      .getPool()
      .query(sql, [id, body.name, body.status ?? null, user.partner_user_id]);
    return res.rows[0];
  }

  @Get()
  @ApiOkResponse({ type: PartnersListResponseDto })
  async listPartners(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const pageSize = parsePageSize({ pageSizeRaw });
    const c = decodeCursor(cursor);

    const baseWhere: string[] = [];
    const baseParams: any[] = [];
    let param = 1;

    if (status) {
      baseWhere.push(`status = $${param++}`);
      baseParams.push(status);
    }
    if (q) {
      baseWhere.push(`name ILIKE $${param++}`);
      baseParams.push(`%${q}%`);
    }
    if (user.role !== 'platform_admin') {
      baseWhere.push(`id = $${param++}`);
      baseParams.push(user.partner_id);
    }

    const baseWhereSql = baseWhere.length > 0 ? `WHERE ${baseWhere.join(' AND ')}` : '';
    const countRes = await this.org
      .getPool()
      .query(`SELECT COUNT(1)::int AS total_count FROM ${this.org.partnersTable} ${baseWhereSql}`, baseParams);
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const where: string[] = [...baseWhere];
    const params: any[] = [...baseParams];
    param = params.length + 1;
    if (c) {
      where.push(`(name, id) > ($${param++}, $${param++})`);
      params.push(c.sort_key, c.id);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const sql = `
      SELECT id, name, status
      FROM ${this.org.partnersTable}
      ${whereSql}
      ORDER BY name ASC, id ASC
      LIMIT $${param++}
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

  @Get(':partner_id')
  @ApiOkResponse({ type: PartnerDto })
  async getPartner(@CurrentUser() user: AuthUser, @Param('partner_id') partnerId: string) {
    if (user.role !== 'platform_admin' && user.partner_id !== partnerId) {
      throw new NotFoundException('Partner not found');
    }
    const sql = `
      SELECT id, name, status
      FROM ${this.org.partnersTable}
      WHERE id = $1
      LIMIT 1
    `;
    const res = await this.org.getPool().query(sql, [partnerId]);
    if (res.rows.length === 0) throw new NotFoundException('Partner not found');
    return res.rows[0];
  }

  @Patch(':partner_id')
  @ApiOkResponse({ type: PartnerDto })
  async updatePartner(
    @CurrentUser() user: AuthUser,
    @Param('partner_id') partnerId: string,
    @Body() body: UpdatePartnerDto,
  ) {
    if (user.role !== 'platform_admin' && user.partner_id !== partnerId) {
      throw new NotFoundException('Partner not found');
    }
    // partner_admin can update their partner metadata; partner_editor/viewer cannot.
    if (user.role !== 'platform_admin' && user.role !== 'partner_admin') {
      // For resource-specific endpoints we intentionally return 404 to reduce discovery.
      throw new NotFoundException('Partner not found');
    }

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
    if (sets.length === 0) {
      return this.getPartner(user, partnerId);
    }
    sets.push(`updated_by = $${p++}`);
    sets.push(`updated_at = NOW()`);
    params.push(user.partner_user_id);
    params.push(partnerId);
    const sql = `
      UPDATE ${this.org.partnersTable}
      SET ${sets.join(', ')}
      WHERE id = $${p++}
      RETURNING id, name, status
    `;
    const res = await this.org.getPool().query(sql, params);
    if (res.rows.length === 0) throw new NotFoundException('Partner not found');
    return res.rows[0];
  }
}
