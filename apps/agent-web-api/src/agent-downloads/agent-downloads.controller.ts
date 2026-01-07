import { Controller, Get, Param, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { AgentReleasesService } from './agent-releases.service';
import { AgentDownloadQueryDto, AgentReleaseQueryDto } from './dto';
import { AgentDownloadLinksResponseDto, AgentReleaseDto, AgentReleasesListResponseDto } from './responses.dto';
import { parsePageSize } from '../shared/pagination-query';

@ApiTags('agent-downloads')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('v1/agent')
export class AgentDownloadsController {
  constructor(private readonly releases: AgentReleasesService) {}

  @Get('releases/latest')
  @ApiOkResponse({ type: AgentReleaseDto })
  async latest(@Query() query: AgentReleaseQueryDto) {
    return this.releases.getLatest({ channel: query.channel, platform: query.platform, arch: query.arch });
  }

  @Get('downloads/links')
  @ApiOkResponse({ type: AgentDownloadLinksResponseDto })
  async links(@Query() query: AgentReleaseQueryDto) {
    return this.releases.downloadLinks({ channel: query.channel });
  }

  @Get('releases/:version')
  @ApiOkResponse({ type: AgentReleaseDto })
  async byVersion(@Param('version') version: string, @Query() query: AgentReleaseQueryDto) {
    return this.releases.getByVersion({ version, channel: query.channel, platform: query.platform, arch: query.arch });
  }

  @Get('releases')
  @ApiOkResponse({ type: AgentReleasesListResponseDto })
  async list(
    @Query() query: AgentReleaseQueryDto,
    @Query('page_size') pageSizeRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const pageSize = parsePageSize({ pageSizeRaw, limitRaw });
    return this.releases.list({ channel: query.channel, platform: query.platform, arch: query.arch, pageSize, cursor });
  }

  @Get('downloads/latest')
  async downloadLatest(@Query() query: AgentDownloadQueryDto, @Res() res: Response) {
    const url = await this.releases.redirectUrl({
      version: 'latest',
      platform: query.platform,
      arch: query.arch,
      channel: query.channel,
    });
    res.redirect(302, url);
  }

  @Get('downloads/:version')
  async downloadVersion(
    @Param('version') version: string,
    @Query() query: AgentDownloadQueryDto,
    @Res() res: Response,
  ) {
    const url = await this.releases.redirectUrl({
      version,
      platform: query.platform,
      arch: query.arch,
      channel: query.channel,
    });
    res.redirect(302, url);
  }
}
