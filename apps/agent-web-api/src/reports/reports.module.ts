import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule],
  controllers: [ReportsController],
  providers: [ReportsRepository],
})
export class ReportsModule {}

