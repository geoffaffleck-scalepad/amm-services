import { Injectable } from '@nestjs/common';

import type { AgentChannel, AgentMacosArch, AgentPlatform } from './dto';

@Injectable()
export abstract class IAgentReleasesService {
  abstract getLatest(opts: {
    channel?: AgentChannel;
    platform?: AgentPlatform;
    arch?: AgentMacosArch;
  }): Promise<any>;
  abstract getByVersion(opts: {
    version: string;
    channel?: AgentChannel;
    platform?: AgentPlatform;
    arch?: AgentMacosArch;
  }): Promise<any>;
  abstract redirectUrl(opts: {
    version: 'latest' | string;
    platform: AgentPlatform;
    arch?: AgentMacosArch;
    channel?: AgentChannel;
  }): Promise<string>;
  abstract downloadLinks(opts?: { channel?: AgentChannel }): Promise<any>;
  abstract list(opts: {
    channel?: AgentChannel;
    platform?: AgentPlatform;
    arch?: AgentMacosArch;
    pageSize: number;
    cursor?: string;
  }): Promise<any>;
}
