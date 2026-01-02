import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { DevicesController } from './devices.controller';
import { DevicesRepository } from './devices.repository';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule],
  controllers: [DevicesController],
  providers: [DevicesRepository],
  exports: [DevicesRepository],
})
export class DevicesModule {}

