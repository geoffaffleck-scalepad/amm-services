import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { EnvModule } from '../env/env.module';
import { DatabaseModule } from '../db/database.module';
import { PartnersController } from './partners.controller';
import { TenantsController } from './tenants.controller';
import { DepartmentsController } from './departments.controller';
import { OrgRepository } from './org.repository';
import { PartnersRepository } from './partners.repository';
import { IPartnersRepository } from './partners.repository.interface';
import { TenantsRepository } from './tenants.repository';
import { ITenantsRepository } from './tenants.repository.interface';
import { DepartmentsRepository } from './departments.repository';
import { IDepartmentsRepository } from './departments.repository.interface';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { PaginationHelper } from '../shared/pagination';
import { TypeOrmModule } from '../db/typeorm.module';

@Module({
  imports: [EnvModule, DatabaseModule, TypeOrmModule, AuthModule],
  controllers: [PartnersController, TenantsController, DepartmentsController],
  providers: [
    OrgRepository,
    { provide: IPartnersRepository, useClass: PartnersRepository },
    { provide: ITenantsRepository, useClass: TenantsRepository },
    { provide: IDepartmentsRepository, useClass: DepartmentsRepository },
    { provide: IPaginationHelper, useClass: PaginationHelper },
  ],
  exports: [
    OrgRepository,
    IPartnersRepository,
    ITenantsRepository,
    IDepartmentsRepository,
    IPaginationHelper,
  ],
})
export class OrgModule {}

