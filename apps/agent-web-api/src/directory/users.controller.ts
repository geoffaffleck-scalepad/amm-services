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
    @Query('limit') limitRaw?: string, // back-compat alias
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    const c = decodeCursor(cursor);
    const userKeyCursor = typeof c?.id === 'string' ? (c.id as string) : null;

    const baseWhere: string[] = ['u.tenant_id = $1'];
    const baseParams: any[] = [tenantId];
    let p = 2;

    if (departmentIdRaw) {
      const departmentId = Number(departmentIdRaw);
      if (Number.isFinite(departmentId) && departmentId > 0) {
        baseWhere.push(`u.department_id = $${p++}`);
        baseParams.push(departmentId);
      }
    }
    if (q) {
      baseWhere.push(`(u.user_key ILIKE $${p++} OR u.username ILIKE $${p++})`);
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
    if (userKeyCursor) {
      where.push(`u.user_key > $${p++}`);
      params.push(userKeyCursor);
    }

    const sql = `
      SELECT
        u.user_key,
        u.username,
        u.department_id,
        d.name AS department_name
      FROM ${this.repo.usersTable} u
      LEFT JOIN ${this.repo.departmentsTable} d
        ON d.tenant_id = u.tenant_id AND d.id = u.department_id
      WHERE ${where.join(' AND ')}
      ORDER BY u.user_key ASC
      LIMIT $${p++}
    `;
    params.push(pageSize + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > pageSize;
    const data = hasMore ? res.rows.slice(0, pageSize) : res.rows;
    const nextCursor =
      hasMore && data.length > 0
        ? encodeCursor({ sort_key: null, id: data[data.length - 1].user_key })
        : null;
    return { data, total_count: totalCount, next_cursor: nextCursor };
  }

  @Roles('partner_editor')
  @Patch('tenants/:tenant_id/users/:user_key')
  @ApiOkResponse({ type: UserDirectoryItemDto })
  async updateUser(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('user_key') userKey: string,
    @Body() body: UpdateUserDto,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);

    const client = await this.repo.getPool().connect();
    try {
      await client.query('BEGIN');

      const existing = await client.query(
        `
          SELECT user_key, username, department_id
          FROM ${this.repo.usersTable}
          WHERE tenant_id = $1 AND user_key = $2
          LIMIT 1
        `,
        [tenantId, userKey],
      );
      if (existing.rows.length === 0) throw new NotFoundException('User not found');

      const currentDepartmentId: number | null = existing.rows[0].department_id ?? null;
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
          SET department_id = $1
          WHERE tenant_id = $2 AND user_key = $3
        `,
        [nextDepartmentId, tenantId, userKey],
      );

      // SCD-ish history table, effective "today" (DB current_date).
      if (currentDepartmentId !== nextDepartmentId) {
        await client.query(
          `
            UPDATE ${this.repo.userDepartmentHistoryTable}
            SET effective_to_date = (CURRENT_DATE - INTERVAL '1 day')::date
            WHERE tenant_id = $1
              AND user_key = $2
              AND effective_to_date IS NULL
              AND department_id <> $3
          `,
          [tenantId, userKey, nextDepartmentId],
        );

        await client.query(
          `
            INSERT INTO ${this.repo.userDepartmentHistoryTable}
              (tenant_id, user_key, department_id, effective_from_date, effective_to_date)
            SELECT $1, $2, $3, CURRENT_DATE, NULL
            WHERE NOT EXISTS (
              SELECT 1
              FROM ${this.repo.userDepartmentHistoryTable}
              WHERE tenant_id = $1
                AND user_key = $2
                AND effective_to_date IS NULL
                AND department_id = $3
            )
          `,
          [tenantId, userKey, nextDepartmentId],
        );
      }

      if (body.username !== undefined) {
        await client.query(
          `
            UPDATE ${this.repo.usersTable}
            SET username = $1
            WHERE tenant_id = $2 AND user_key = $3
          `,
          [body.username, tenantId, userKey],
        );
      }

      const updated = await client.query(
        `
          SELECT
            u.user_key,
            u.username,
            u.department_id,
            d.name AS department_name
          FROM ${this.repo.usersTable} u
          LEFT JOIN ${this.repo.departmentsTable} d
            ON d.tenant_id = u.tenant_id AND d.id = u.department_id
          WHERE u.tenant_id = $1 AND u.user_key = $2
          LIMIT 1
        `,
        [tenantId, userKey],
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
    const distinctUserKeys = Array.from(new Set(body.user_keys.filter((k) => k && k.length > 0)));
    if (distinctUserKeys.length === 0) {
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
          SET department_id = $1
          WHERE tenant_id = $2 AND user_key = ANY($3::text[])
          RETURNING user_key
        `,
        [body.department_id, tenantId, distinctUserKeys],
      );

      const updatedKeys: string[] = updated.rows.map((r) => r.user_key);
      if (updatedKeys.length > 0) {
        await client.query(
          `
            UPDATE ${this.repo.userDepartmentHistoryTable}
            SET effective_to_date = (CURRENT_DATE - INTERVAL '1 day')::date
            WHERE tenant_id = $1
              AND user_key = ANY($2::text[])
              AND effective_to_date IS NULL
              AND department_id <> $3
          `,
          [tenantId, updatedKeys, body.department_id],
        );

        await client.query(
          `
            INSERT INTO ${this.repo.userDepartmentHistoryTable}
              (tenant_id, user_key, department_id, effective_from_date, effective_to_date)
            SELECT $1, u.user_key, $2, CURRENT_DATE, NULL
            FROM (SELECT UNNEST($3::text[]) AS user_key) u
            WHERE NOT EXISTS (
              SELECT 1
              FROM ${this.repo.userDepartmentHistoryTable} h
              WHERE h.tenant_id = $1
                AND h.user_key = u.user_key
                AND h.effective_to_date IS NULL
                AND h.department_id = $2
            )
          `,
          [tenantId, body.department_id, updatedKeys],
        );
      }

      await client.query('COMMIT');
      return {
        requested_count: distinctUserKeys.length,
        updated_user_count: updatedKeys.length,
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
