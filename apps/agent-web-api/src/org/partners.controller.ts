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
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { parsePageSize } from '../shared/pagination-query';
import { PartnersRepository } from './partners.repository';
import { CreatePartnerDto, UpdatePartnerDto } from './dto';
import { PartnerDto, PartnersListResponseDto } from './responses.dto';

@ApiTags('org')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1/partners')
export class PartnersController {
  constructor(private readonly partners: PartnersRepository) {}

  @Roles('platform_admin')
  @Post()
  @ApiCreatedResponse({ type: PartnerDto })
  async createPartner(@CurrentUser() user: AuthUser, @Body() body: CreatePartnerDto) {
    const created = await this.partners.create({
      name: body.name,
      status: body.status ?? null,
      createdBy: user.partner_user_id,
    });
    return { id: created.id, name: created.name, status: created.status };
  }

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
    const c = decodeCursor(cursor);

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
        ? encodeCursor({ sort_key: result.nextCursor.sort_key, id: result.nextCursor.id })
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

  @Patch(':partner_id')
  @ApiOkResponse({ type: PartnerDto })
  async updatePartner(
    @CurrentUser() user: AuthUser,
    @Param('partner_id') partnerId: string,
    @Body() body: UpdatePartnerDto,
  ) {
    if (user.role !== 'platform_admin' && user.partner_id !== partnerId) {
      throw new NotFoundException('Partner not found');
    }
    // partner_admin can update their partner metadata; partner_editor/viewer cannot.
    if (user.role !== 'platform_admin' && user.role !== 'partner_admin') {
      // For resource-specific endpoints we intentionally return 404 to reduce discovery.
      throw new NotFoundException('Partner not found');
    }

    if (body.name === undefined && body.status === undefined) {
      return this.getPartner(user, partnerId);
    }
    const updated = await this.partners.update(
      partnerId,
      { name: body.name, status: body.status },
      user.partner_user_id,
    );
    if (!updated) throw new NotFoundException('Partner not found');
    return { id: updated.id, name: updated.name, status: updated.status };
  }
}
