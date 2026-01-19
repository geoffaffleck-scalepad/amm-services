import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { DevicesController } from './devices.controller';
import { DevicesRepository } from './devices.repository';

@Module({
  imports: [TypeOrmModule, AuthModule],
  controllers: [DevicesController],
  providers: [DevicesRepository],
  exports: [DevicesRepository],
})
export class DevicesModule {}

