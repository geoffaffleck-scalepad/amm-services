import { BadRequestException, Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { parseFilter } from '../shared/filtering';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { CatalogRepository } from './catalog.repository';
import { ApplicationCatalogItemDto, ApplicationCatalogListResponseDto } from './responses.dto';

@ApiTags('catalog')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('v1')
export class CatalogController {
  constructor(private readonly repo: CatalogRepository) {}

  @Get('application-catalog')
  @ApiOkResponse({ type: ApplicationCatalogListResponseDto })
  async listCatalog(
    @Query('q') q?: string,
    @Query('type') type?: string,
    @Query('vendor') vendor?: string,
    @Query('category') category?: string,
    @Query('filter') filter?: Record<string, string>,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
  ) {
    // Standards: prefer filter[field]=op:value over ad-hoc query params.
    if (filter?.type) {
      const f = parseFilter(filter.type);
      if (f.op !== 'eq') throw new BadRequestException('filter[type] only supports eq:');
      type = f.value;
    }
    if (filter?.vendor) {
      const f = parseFilter(filter.vendor);
      if (f.op !== 'eq') throw new BadRequestException('filter[vendor] only supports eq:');
      vendor = f.value;
    }
    if (filter?.category) {
      const f = parseFilter(filter.category);
      if (f.op !== 'eq') throw new BadRequestException('filter[category] only supports eq:');
      category = f.value;
    }
    if (filter?.canonical_name) {
      const f = parseFilter(filter.canonical_name);
      if (f.op === 'eq') q = f.value;
      else if (f.op === 'cont') q = f.value;
      else throw new BadRequestException('filter[canonical_name] only supports eq:/cont:');
    }

    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    const c = decodeCursor(cursor);
    const cursorName = typeof c?.sort_key === 'string' ? (c.sort_key as string) : null;
    const cursorId = typeof c?.id === 'number' ? (c.id as number) : null;

    const baseWhere: string[] = [];
    const baseParams: any[] = [];
    let p = 1;

    if (type) {
      baseWhere.push(`type = $${p++}`);
      baseParams.push(type);
    }
    if (vendor) {
      baseWhere.push(`vendor = $${p++}`);
      baseParams.push(vendor);
    }
    if (category) {
      baseWhere.push(`category = $${p++}`);
      baseParams.push(category);
    }
    if (q) {
      baseWhere.push(`canonical_name ILIKE $${p++}`);
      baseParams.push(`%${q}%`);
    }

    const baseWhereSql = baseWhere.length > 0 ? `WHERE ${baseWhere.join(' AND ')}` : '';
    const countRes = await this.repo
      .getPool()
      .query(`SELECT COUNT(1)::int AS total_count FROM ${this.repo.applicationCatalogTable} ${baseWhereSql}`, baseParams);
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const where: string[] = [...baseWhere];
    const params: any[] = [...baseParams];
    p = params.length + 1;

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
    params.push(pageSize + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({
            sort_key: data[data.length - 1].canonical_name,
            id: Number(data[data.length - 1].application_id),
          })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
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
