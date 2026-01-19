import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { EnvModule } from '../env/env.module';
import { DatabaseModule } from '../db/database.module';
import { PartnersController } from './partners.controller';
import { TenantsController } from './tenants.controller';
import { DepartmentsController } from './departments.controller';
import { OrgRepository } from './org.repository';
import { PartnersRepository } from './partners.repository';
import { TenantsRepository } from './tenants.repository';
import { DepartmentsRepository } from './departments.repository';
import { TypeOrmModule } from '../db/typeorm.module';

@Module({
  imports: [EnvModule, DatabaseModule, TypeOrmModule, AuthModule],
  controllers: [PartnersController, TenantsController, DepartmentsController],
  providers: [OrgRepository, PartnersRepository, TenantsRepository, DepartmentsRepository],
  exports: [OrgRepository, PartnersRepository, TenantsRepository, DepartmentsRepository],
})
export class OrgModule {}

