import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { CatalogRepository } from './catalog.repository';
import { ApplicationCatalogItemDto, ApplicationCatalogListResponseDto } from './responses.dto';

@ApiTags('catalog')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class CatalogController {
  constructor(private readonly repo: CatalogRepository) {}

  @Get('application-catalog')
  @ApiOkResponse({ type: ApplicationCatalogListResponseDto })
  async listCatalog(
    @Query('q') q?: string,
    @Query('type') type?: string,
    @Query('vendor') vendor?: string,
    @Query('category') category?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = Math.min(Math.max(limitRaw ? Number(limitRaw) : 50, 1), 200);
    const c = decodeCursor(cursor);
    const cursorName = typeof c?.sort_key === 'string' ? (c.sort_key as string) : null;
    const cursorId = typeof c?.id === 'number' ? (c.id as number) : null;

    const where: string[] = [];
    const params: any[] = [];
    let p = 1;

    if (type) {
      where.push(`type = $${p++}`);
      params.push(type);
    }
    if (vendor) {
      where.push(`vendor = $${p++}`);
      params.push(vendor);
    }
    if (category) {
      where.push(`category = $${p++}`);
      params.push(category);
    }
    if (q) {
      where.push(`canonical_name ILIKE $${p++}`);
      params.push(`%${q}%`);
    }
    if (cursorName !== null && cursorId !== null) {
      where.push(`(canonical_name, id) > ($${p++}, $${p++})`);
      params.push(cursorName, cursorId);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const sql = `
      SELECT
        id AS application_id,
        canonical_name,
        type,
        vendor,
        category,
        app_keys,
        domain_keys
      FROM ${this.repo.applicationCatalogTable}
      ${whereSql}
      ORDER BY canonical_name ASC, id ASC
      LIMIT $${p++}
    `;
    params.push(limit + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > limit;
    const items = hasMore ? res.rows.slice(0, limit) : res.rows;
    const nextCursor =
      hasMore && items.length > 0
        ? encodeCursor({
            sort_key: items[items.length - 1].canonical_name,
            id: Number(items[items.length - 1].application_id),
          })
        : null;
    return { items, next_cursor: nextCursor, has_more: hasMore };
  }

  @Get('application-catalog/:application_id')
  @ApiOkResponse({ type: ApplicationCatalogItemDto })
  async getCatalogItem(@Param('application_id') applicationIdRaw: string) {
    const applicationId = Number(applicationIdRaw);
    if (!Number.isFinite(applicationId) || applicationId <= 0) {
      throw new NotFoundException('Application not found');
    }
    const sql = `
      SELECT
        id AS application_id,
        canonical_name,
        type,
        vendor,
        category,
        app_keys,
        domain_keys
      FROM ${this.repo.applicationCatalogTable}
      WHERE id = $1
      LIMIT 1
    `;
    const res = await this.repo.getPool().query(sql, [applicationId]);
    if (res.rows.length === 0) throw new NotFoundException('Application not found');
    return res.rows[0];
  }
}
