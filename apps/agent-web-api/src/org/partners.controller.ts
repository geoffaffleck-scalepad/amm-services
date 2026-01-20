import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUser } from '../auth/types';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { parsePageSize } from '../shared/pagination-query';
import { IPartnersRepository } from './partners.repository.interface';
import { PartnerDto, PartnersListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1/partners')
export class PartnersController {
  constructor(
    private readonly partners: IPartnersRepository,
    private readonly pagination: IPaginationHelper,
  ) {}

  @Get()
  @ApiOkResponse({ type: PartnersListResponseDto })
  async listPartners(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('page_size') pageSizeRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const pageSize = parsePageSize({ pageSizeRaw });
    const c = this.pagination.decodeCursor(cursor);

    const baseWhere: string[] = [];
    const baseParams: any[] = [];
    let param = 1;

    if (status) {
      baseWhere.push(`status = $${param++}`);
      baseParams.push(status);
    }
    if (q) {
      baseWhere.push(`name ILIKE $${param++}`);
      baseParams.push(`%${q}%`);
    }
    if (user.role !== 'platform_admin') {
      baseWhere.push(`id = $${param++}`);
      baseParams.push(user.partner_id);
    }

    const baseWhereSql = baseWhere.length > 0 ? `WHERE ${baseWhere.join(' AND ')}` : '';
    const result = await this.partners.list({
      status,
      q,
      pageSize,
      cursorName: typeof c?.sort_key === 'string' ? c.sort_key : null,
      cursorId: typeof c?.id === 'string' ? c.id : null,
      limitToPartnerId: user.role === 'platform_admin' ? null : user.partner_id,
    });
    return {
      data: result.data.map((row) => ({ id: row.id, name: row.name, status: row.status })),
      total_count: result.totalCount,
      next_cursor: result.nextCursor
        ? this.pagination.encodeCursor({ sort_key: result.nextCursor.sort_key, id: result.nextCursor.id })
        : null,
    };
  }

  @Get(':partner_id')
  @ApiOkResponse({ type: PartnerDto })
  async getPartner(@CurrentUser() user: AuthUser, @Param('partner_id') partnerId: string) {
    if (user.role !== 'platform_admin' && user.partner_id !== partnerId) {
      throw new NotFoundException('Partner not found');
    }
    const partner = await this.partners.getById(partnerId);
    if (!partner) throw new NotFoundException('Partner not found');
    return { id: partner.id, name: partner.name, status: partner.status };
  }

}
