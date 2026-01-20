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
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { Roles } from '../auth/roles.decorator';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { UsersRepository } from './users.repository';
import { DepartmentsRepository } from '../org/departments.repository';
import { BulkDepartmentAssignDto, UpdateUserDto } from './dto';
import { BulkDepartmentAssignResponseDto, UserDirectoryItemDto, UsersListResponseDto } from './responses.dto';

@ApiTags('directory')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class UsersController {
  constructor(
    private readonly users: UsersRepository,
    private readonly departments: DepartmentsRepository,
    private readonly scope: IScopeService,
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

    const result = await this.users.listWithDepartments({
      tenantId,
      departmentId: departmentIdRaw,
      q,
      pageSize,
      cursorId: userIdCursor ?? null,
    });

    const nextCursor =
      result.nextCursor && encodeCursor({ sort_key: null, id: result.nextCursor.id });
    return { data: result.data, total_count: result.totalCount, next_cursor: nextCursor ?? null };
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

    const existing = await this.users.getByTenantAndId(tenantId, userId);
    if (!existing) throw new NotFoundException('User not found');

    const nextDepartmentId = body.department_id;
    if (nextDepartmentId && existing.departmentId !== nextDepartmentId) {
      const dept = await this.departments.getByTenantAndId(tenantId, nextDepartmentId);
      if (!dept) throw new NotFoundException('Department not found');
    }

    await this.users.update(
      tenantId,
      userId,
      {
        departmentId: body.department_id,
        username: body.username,
      },
      user.partner_user_id,
    );

    const item = await this.users.getWithDepartment(tenantId, userId);
    if (!item) throw new NotFoundException('User not found');
    return item;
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

    const dept = await this.departments.getByTenantAndId(tenantId, body.department_id);
    if (!dept) throw new NotFoundException('Department not found');

    await this.users.bulkAssignDepartment(
      tenantId,
      distinctUserIds,
      body.department_id,
      user.partner_user_id,
    );

    return {
      requested_count: distinctUserIds.length,
      updated_user_count: distinctUserIds.length,
    };
  }
}
