import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { CatalogController } from './catalog.controller';
import { CatalogRepository } from './catalog.repository';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule],
  controllers: [CatalogController],
  providers: [CatalogRepository],
})
export class CatalogModule {}

