import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { Roles } from '../auth/roles.decorator';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import type { AuthUser } from '../auth/types';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { parsePageSize } from '../shared/pagination-query';
import { IEnrollmentTokensRepository } from './enrollment-tokens.repository.interface';
import { EnrollmentTokensListResponseDto } from './responses.dto';

function formatTokenPreview(preview: string | null): string | null {
  if (!preview) return null;
  return preview.startsWith('...') ? preview : `...${preview}`;
}

@ApiTags('enrollment-tokens')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class EnrollmentTokensController {
  constructor(
    private readonly tokens: IEnrollmentTokensRepository,
    private readonly scope: IScopeService,
    private readonly pagination: IPaginationHelper,
  ) {}

  @Roles('partner_editor')
  @Get('enrollment-tokens')
  @ApiOkResponse({ type: EnrollmentTokensListResponseDto })
  async list(
    @CurrentUser() user: AuthUser,
    @Query('tenant_id') tenantId?: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('cursor') cursor?: string,
  ): Promise<EnrollmentTokensListResponseDto> {
    if (!tenantId) throw new BadRequestException('tenant_id is required');
    await this.scope.assertTenantInScope(user, tenantId);

    const pageSize = parsePageSize({ pageSizeRaw });
    const decoded = this.pagination.decodeCursor(cursor);
    const cursorEpoch = typeof decoded?.sort_key === 'number' ? decoded.sort_key : null;
    const cursorId = typeof decoded?.id === 'string' ? decoded.id : null;
    const cursorCreatedAt = cursorEpoch !== null ? new Date(cursorEpoch) : null;

    const result = await this.tokens.list({
      tenantId,
      partnerId: user.role === 'platform_admin' ? null : user.partner_id,
      pageSize,
      cursorCreatedAt,
      cursorId,
    });

    const data = result.data.map((row) => ({
      token_id: row.id,
      tenant_id: row.tenantId,
      partner_id: row.partnerId,
      site_id: row.siteId,
      description: row.description ?? '',
      token_preview: formatTokenPreview(row.tokenPreview),
      max_uses: row.maxUses,
      remaining_uses: row.remainingUses,
      expires_at_utc: row.expiresAtUtc ? row.expiresAtUtc.toISOString() : null,
      status: row.status,
      created_at: row.createdAt ? row.createdAt.toISOString() : null,
    }));

    const nextCursor =
      result.nextCursor &&
      this.pagination.encodeCursor({
        sort_key: result.nextCursor.sort_key,
        id: result.nextCursor.id,
      });

    return { data, total_count: result.totalCount, next_cursor: nextCursor ?? null };
  }
}
