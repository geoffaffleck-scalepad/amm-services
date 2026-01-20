import { Module } from '@nestjs/common';

import { EnvModule } from '../env/env.module';
import { AuthModule } from '../auth/auth.module';
import { AgentDownloadsController } from './agent-downloads.controller';
import { AgentReleasesService } from './agent-releases.service';
import { IAgentReleasesService } from './agent-releases.service.interface';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { PaginationHelper } from '../shared/pagination';

@Module({
  imports: [EnvModule, AuthModule],
  controllers: [AgentDownloadsController],
  providers: [
    { provide: IAgentReleasesService, useClass: AgentReleasesService },
    { provide: IPaginationHelper, useClass: PaginationHelper },
  ],
})
export class AgentDownloadsModule {}

