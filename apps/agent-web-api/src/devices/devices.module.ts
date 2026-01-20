import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { PaginationHelper } from '../shared/pagination';
import { DevicesController } from './devices.controller';
import { DevicesRepository } from './devices.repository';
import { IDevicesRepository } from './devices.repository.interface';

@Module({
  imports: [TypeOrmModule, AuthModule],
  controllers: [DevicesController],
  providers: [
    { provide: IDevicesRepository, useClass: DevicesRepository },
    { provide: IPaginationHelper, useClass: PaginationHelper },
  ],
  exports: [IDevicesRepository, IPaginationHelper],
})
export class DevicesModule {}

