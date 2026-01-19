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
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { DirectoryRepository } from './directory.repository';
import { BulkDepartmentAssignDto, UpdateUserDto } from './dto';
import { BulkDepartmentAssignResponseDto, UserDirectoryItemDto, UsersListResponseDto } from './responses.dto';

@ApiTags('directory')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('internal/v1')
export class UsersController {
  constructor(
    private readonly repo: DirectoryRepository,
    private readonly scope: ScopeService,
  ) {}

  @Get('tenants/:tenant_id/users')
  @ApiOkResponse({ type: UsersListResponseDto })
	  async listUsers(
	    @CurrentUser() user: AuthUser,
	    @Param('tenant_id') tenantId: string,
	    @Query('department_id') departmentIdRaw?: string,
	    @Query('q') q?: string,
	    @Query('page_size') pageSizeRaw?: string,
	    @Query('cursor') cursor?: string,
	  ) {
	    await this.scope.assertTenantInScope(user, tenantId);
	    const pageSize = parsePageSize({ pageSizeRaw });
	    const c = decodeCursor(cursor);
    const userIdCursor = typeof c?.id === 'string' ? (c.id as string) : null;

    const baseWhere: string[] = ['u.tenant_id = $1'];
    const baseParams: any[] = [tenantId];
    let p = 2;

    if (departmentIdRaw) {
      baseWhere.push(`u.department_id = $${p++}`);
      baseParams.push(departmentIdRaw);
    }
    if (q) {
      baseWhere.push(`(u.id::text ILIKE $${p++} OR u.username ILIKE $${p++})`);
      baseParams.push(`%${q}%`, `%${q}%`);
    }

    const countRes = await this.repo.getPool().query(
      `
        SELECT COUNT(1)::int AS total_count
        FROM ${this.repo.usersTable} u
        WHERE ${baseWhere.join(' AND ')}
      `,
      baseParams,
    );
    const totalCount = Number(countRes.rows?.[0]?.total_count ?? 0);

    const where: string[] = [...baseWhere];
    const params: any[] = [...baseParams];
    p = params.length + 1;
    if (userIdCursor) {
      where.push(`u.id > $${p++}`);
      params.push(userIdCursor);
    }

    const sql = `
      SELECT
        u.id,
        u.username,
        u.department_id,
        d.name AS department_name
      FROM ${this.repo.usersTable} u
      LEFT JOIN ${this.repo.departmentsTable} d
        ON d.tenant_id = u.tenant_id AND d.id = u.department_id
      WHERE ${where.join(' AND ')}
      ORDER BY u.id ASC
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({ sort_key: null, id: data[data.length - 1].id })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
  }

  @Roles('partner_editor')
  @Patch('tenants/:tenant_id/users/:user_id')
  @ApiOkResponse({ type: UserDirectoryItemDto })
  async updateUser(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('user_id') userId: string,
    @Body() body: UpdateUserDto,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);

    const client = await this.repo.getPool().connect();
    try {
      await client.query('BEGIN');

      const existing = await client.query(
        `
          SELECT id, username, department_id
          FROM ${this.repo.usersTable}
          WHERE tenant_id = $1 AND id = $2
          LIMIT 1
        `,
        [tenantId, userId],
      );
      if (existing.rows.length === 0) throw new NotFoundException('User not found');

      const currentDepartmentId: string | null = existing.rows[0].department_id ?? null;
      const nextDepartmentId = body.department_id;

      // Validate department exists (allow if unchanged).
      if (currentDepartmentId !== nextDepartmentId) {
        const dept = await client.query(
          `
            SELECT 1
            FROM ${this.repo.departmentsTable}
            WHERE tenant_id = $1 AND id = $2
            LIMIT 1
          `,
          [tenantId, nextDepartmentId],
        );
        if (dept.rows.length === 0) {
          throw new NotFoundException('Department not found');
        }
      }

      await client.query(
        `
          UPDATE ${this.repo.usersTable}
          SET department_id = $1,
              updated_by = $4,
              updated_at = NOW()
          WHERE tenant_id = $2 AND id = $3
        `,
        [nextDepartmentId, tenantId, userId, user.partner_user_id],
      );

      if (body.username !== undefined) {
        await client.query(
          `
            UPDATE ${this.repo.usersTable}
            SET username = $1,
                updated_by = $4,
                updated_at = NOW()
            WHERE tenant_id = $2 AND id = $3
          `,
          [body.username, tenantId, userId, user.partner_user_id],
        );
      }

      const updated = await client.query(
        `
          SELECT
            u.id,
            u.username,
            u.department_id,
            d.name AS department_name
          FROM ${this.repo.usersTable} u
          LEFT JOIN ${this.repo.departmentsTable} d
            ON d.tenant_id = u.tenant_id AND d.id = u.department_id
          WHERE u.tenant_id = $1 AND u.id = $2
          LIMIT 1
        `,
        [tenantId, userId],
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  @Roles('partner_editor')
  @Post('tenants/:tenant_id/users/bulk-department-assign')
  @ApiOkResponse({ type: BulkDepartmentAssignResponseDto })
  async bulkDepartmentAssign(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Body() body: BulkDepartmentAssignDto,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const distinctUserIds = Array.from(new Set(body.user_ids.filter((id) => id && id.length > 0)));
    if (distinctUserIds.length === 0) {
      return { requested_count: 0, updated_user_count: 0 };
    }

    const client = await this.repo.getPool().connect();
    try {
      await client.query('BEGIN');

      // Ensure department exists.
      const dept = await client.query(
        `
          SELECT 1
          FROM ${this.repo.departmentsTable}
          WHERE tenant_id = $1 AND id = $2
          LIMIT 1
        `,
        [tenantId, body.department_id],
      );
      if (dept.rows.length === 0) throw new NotFoundException('Department not found');

      const updated = await client.query(
        `
          UPDATE ${this.repo.usersTable}
          SET department_id = $1,
              updated_by = $4,
              updated_at = NOW()
          WHERE tenant_id = $2 AND id = ANY($3::text[])
          RETURNING id
        `,
        [body.department_id, tenantId, distinctUserIds, user.partner_user_id],
      );

      const updatedIds: string[] = updated.rows.map((r) => r.id);

      await client.query('COMMIT');
      return {
        requested_count: distinctUserIds.length,
        updated_user_count: updatedIds.length,
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
