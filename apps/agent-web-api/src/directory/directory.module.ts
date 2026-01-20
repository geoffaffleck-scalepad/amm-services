import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { IUsersRepository } from './users.repository.interface';
import { UserDevicesRepository } from './user-devices.repository';
import { IUserDevicesRepository } from './user-devices.repository.interface';
import { OrgModule } from '../org/org.module';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { PaginationHelper } from '../shared/pagination';

@Module({
  imports: [TypeOrmModule, AuthModule, OrgModule],
  controllers: [UsersController],
  providers: [
    { provide: IUsersRepository, useClass: UsersRepository },
    { provide: IUserDevicesRepository, useClass: UserDevicesRepository },
    { provide: IPaginationHelper, useClass: PaginationHelper },
  ],
})
export class DirectoryModule {}

