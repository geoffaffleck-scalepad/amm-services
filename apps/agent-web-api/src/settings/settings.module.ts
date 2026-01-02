import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { DevicesModule } from '../devices/devices.module';
import { SettingsController } from './settings.controller';
import { SettingsRepository } from './settings.repository';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule, DevicesModule],
  controllers: [SettingsController],
  providers: [SettingsRepository],
})
export class SettingsModule {}

