import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import type { AuthUser } from '../auth/types';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { parsePageSize } from '../shared/pagination-query';
import { IUsersRepository } from './users.repository.interface';
import { UsersListResponseDto } from './responses.dto';

@ApiTags('directory')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class UsersController {
  constructor(
    private readonly users: IUsersRepository,
    private readonly scope: IScopeService,
    private readonly pagination: IPaginationHelper,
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
    const c = this.pagination.decodeCursor(cursor);
    const userIdCursor = typeof c?.id === 'string' ? (c.id as string) : null;

    const result = await this.users.listWithDepartments({
      tenantId,
      departmentId: departmentIdRaw,
      q,
      pageSize,
      cursorId: userIdCursor ?? null,
    });

    const nextCursor =
      result.nextCursor &&
      this.pagination.encodeCursor({ sort_key: null, id: result.nextCursor.id });
    return { data: result.data, total_count: result.totalCount, next_cursor: nextCursor ?? null };
  }

}
