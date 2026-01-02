import {
  Body,
  Controller,
  Delete,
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
import { OrgRepository } from './org.repository';
import { CreateDepartmentDto, UpdateDepartmentDto } from './dto';
import { DepartmentDto, DepartmentsListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class DepartmentsController {
  constructor(
    private readonly org: OrgRepository,
    private readonly scope: ScopeService,
  ) {}

  @Roles('partner_editor')
  @Post('tenants/:tenant_id/departments')
  @ApiCreatedResponse({ type: DepartmentDto })
  async createDepartment(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Body() body: CreateDepartmentDto,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const sql = `
      INSERT INTO ${this.org.departmentsTable} (tenant_id, name, description, status)
      VALUES ($1, $2, $3, 'active')
      RETURNING id, tenant_id, name, description, status
    `;
    const res = await this.org
      .getPool()
      .query(sql, [tenantId, body.name, body.description ?? null]);
    return res.rows[0];
  }

  @Get('tenants/:tenant_id/departments')
  @ApiOkResponse({ type: DepartmentsListResponseDto })
  async listDepartments(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('status') status?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const where: string[] = ['tenant_id = $1'];
    const params: any[] = [tenantId];
    if (status) {
      where.push('status = $2');
      params.push(status);
    }
    const sql = `
      SELECT id, tenant_id, name, description, status
      FROM ${this.org.departmentsTable}
      WHERE ${where.join(' AND ')}
      ORDER BY name ASC, id ASC
    `;
    const res = await this.org.getPool().query(sql, params);
    return { items: res.rows, next_cursor: null, has_more: false };
  }

  @Roles('partner_editor')
  @Patch('tenants/:tenant_id/departments/:department_id')
  @ApiOkResponse({ type: DepartmentDto })
  async updateDepartment(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('department_id') departmentIdRaw: string,
    @Body() body: UpdateDepartmentDto,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const departmentId = Number(departmentIdRaw);
    if (!Number.isFinite(departmentId) || departmentId <= 0) {
      throw new NotFoundException('Department not found');
    }
    const sets: string[] = [];
    const params: any[] = [];
    let p = 1;
    if (body.name !== undefined) {
      sets.push(`name = $${p++}`);
      params.push(body.name);
    }
    if (body.description !== undefined) {
      sets.push(`description = $${p++}`);
      params.push(body.description);
    }
    if (sets.length === 0) {
      const existing = await this.org.getPool().query(
        `
          SELECT id, tenant_id, name, description, status
          FROM ${this.org.departmentsTable}
          WHERE tenant_id = $1 AND id = $2
          LIMIT 1
        `,
        [tenantId, departmentId],
      );
      if (existing.rows.length === 0) throw new NotFoundException('Department not found');
      return existing.rows[0];
    }
    params.push(tenantId, departmentId);
    const sql = `
      UPDATE ${this.org.departmentsTable}
      SET ${sets.join(', ')}
      WHERE tenant_id = $${p++} AND id = $${p++}
      RETURNING id, tenant_id, name, description, status
    `;
    const res = await this.org.getPool().query(sql, params);
    if (res.rows.length === 0) throw new NotFoundException('Department not found');
    return res.rows[0];
  }

  @Roles('partner_editor')
  @Delete('tenants/:tenant_id/departments/:department_id')
  @ApiOkResponse({ type: DepartmentDto })
  async deleteDepartment(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('department_id') departmentIdRaw: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const departmentId = Number(departmentIdRaw);
    if (!Number.isFinite(departmentId) || departmentId <= 0) {
      throw new NotFoundException('Department not found');
    }
    const sql = `
      UPDATE ${this.org.departmentsTable}
      SET status = 'inactive'
      WHERE tenant_id = $1 AND id = $2
      RETURNING id, tenant_id, name, description, status
    `;
    const res = await this.org.getPool().query(sql, [tenantId, departmentId]);
    if (res.rows.length === 0) throw new NotFoundException('Department not found');
    return res.rows[0];
  }
}
