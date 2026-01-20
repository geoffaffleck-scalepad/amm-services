import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { Roles } from '../auth/roles.decorator';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import type { AuthUser } from '../auth/types';
import { IDepartmentsRepository } from './departments.repository.interface';
import { CreateDepartmentDto, UpdateDepartmentDto } from './dto';
import { DepartmentDto, DepartmentsListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class DepartmentsController {
  constructor(
    private readonly departments: IDepartmentsRepository,
    private readonly scope: IScopeService,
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
    const created = await this.departments.create({
      tenantId,
      name: body.name,
      description: body.description ?? null,
      createdBy: user.partner_user_id,
    });
    return {
      id: created.id,
      tenant_id: created.tenantId,
      name: created.name,
      description: created.description,
    };
  }

  @Get('tenants/:tenant_id/departments')
  @ApiOkResponse({ type: DepartmentsListResponseDto })
  async listDepartments(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const rows = await this.departments.listByTenant(tenantId);
    return { data: rows, total_count: rows.length, next_cursor: null };
  }

  @Roles('partner_editor')
  @Patch('tenants/:tenant_id/departments/:department_id')
  @ApiOkResponse({ type: DepartmentDto })
  async updateDepartment(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('department_id') departmentId: string,
    @Body() body: UpdateDepartmentDto,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    if (body.name === undefined && body.description === undefined) {
      const existing = await this.departments.getByTenantAndId(tenantId, departmentId);
      if (!existing) throw new NotFoundException('Department not found');
      return {
        id: existing.id,
        tenant_id: existing.tenantId,
        name: existing.name,
        description: existing.description,
      };
    }
    const updated = await this.departments.update(
      tenantId,
      departmentId,
      { name: body.name, description: body.description },
      user.partner_user_id,
    );
    if (!updated) throw new NotFoundException('Department not found');
    return {
      id: updated.id,
      tenant_id: updated.tenantId,
      name: updated.name,
      description: updated.description,
    };
  }

  @Roles('partner_editor')
  @Delete('tenants/:tenant_id/departments/:department_id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Department deleted.' })
  async deleteDepartment(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Param('department_id') departmentId: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const deleted = await this.departments.delete(tenantId, departmentId);
    if (deleted <= 0) throw new NotFoundException('Department not found');
  }
}
