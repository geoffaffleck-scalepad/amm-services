import { Module } from '@nestjs/common';

import { EnvModule } from '../env/env.module';
import { AuthModule } from '../auth/auth.module';
import { AgentDownloadsController } from './agent-downloads.controller';
import { AgentReleasesService } from './agent-releases.service';

@Module({
  imports: [EnvModule, AuthModule],
  controllers: [AgentDownloadsController],
  providers: [AgentReleasesService],
})
export class AgentDownloadsModule {}

