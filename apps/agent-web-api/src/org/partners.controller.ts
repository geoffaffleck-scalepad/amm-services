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
import { OrgRepository } from './org.repository';
import { CreatePartnerDto, UpdatePartnerDto } from './dto';
import { randomUUID } from 'crypto';
import { PartnerDto, PartnersListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('partners')
export class PartnersController {
  constructor(private readonly org: OrgRepository) {}

  @Roles('platform_admin')
  @Post()
  @ApiCreatedResponse({ type: PartnerDto })
  async createPartner(@Body() body: CreatePartnerDto) {
    const id = randomUUID();
    const sql = `
      INSERT INTO ${this.org.partnersTable} (id, name, status)
      VALUES ($1, $2, COALESCE($3, 'active'))
      RETURNING id, name, status
    `;
    const res = await this.org
      .getPool()
      .query(sql, [id, body.name, body.status ?? null]);
    return res.rows[0];
  }

  @Get()
  @ApiOkResponse({ type: PartnersListResponseDto })
  async listPartners(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = Math.min(Math.max(limitRaw ? Number(limitRaw) : 50, 1), 200);
    const c = decodeCursor(cursor);

    const where: string[] = [];
    const params: any[] = [];
    let param = 1;

    if (status) {
      where.push(`status = $${param++}`);
      params.push(status);
    }
    if (q) {
      where.push(`name ILIKE $${param++}`);
      params.push(`%${q}%`);
    }
    if (user.role !== 'platform_admin') {
      where.push(`id = $${param++}`);
      params.push(user.partner_id);
    }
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
    params.push(limit + 1);

    const res = await this.org.getPool().query(sql, params);
    const hasMore = res.rows.length > limit;
    const items = hasMore ? res.rows.slice(0, limit) : res.rows;
    const nextCursor =
      hasMore && items.length > 0
        ? encodeCursor({ sort_key: items[items.length - 1].name, id: items[items.length - 1].id })
        : null;

    return { items, next_cursor: nextCursor, has_more: hasMore };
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
