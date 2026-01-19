import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UserDevicesRepository } from './user-devices.repository';
import { OrgModule } from '../org/org.module';

@Module({
  imports: [TypeOrmModule, AuthModule, OrgModule],
  controllers: [UsersController],
  providers: [UsersRepository, UserDevicesRepository],
})
export class DirectoryModule {}

