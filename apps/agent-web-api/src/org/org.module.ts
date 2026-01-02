import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { PartnersController } from './partners.controller';
import { TenantsController } from './tenants.controller';
import { DepartmentsController } from './departments.controller';
import { OrgRepository } from './org.repository';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule],
  controllers: [PartnersController, TenantsController, DepartmentsController],
  providers: [OrgRepository],
  exports: [OrgRepository],
})
export class OrgModule {}

