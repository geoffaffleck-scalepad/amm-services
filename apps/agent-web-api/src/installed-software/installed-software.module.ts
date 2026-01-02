import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { InstalledSoftwareController } from './installed-software.controller';
import { InstalledSoftwareRepository } from './installed-software.repository';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule],
  controllers: [InstalledSoftwareController],
  providers: [InstalledSoftwareRepository],
})
export class InstalledSoftwareModule {}

