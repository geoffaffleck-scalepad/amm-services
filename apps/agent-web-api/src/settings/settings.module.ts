import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { EnvModule } from '../env/env.module';
import { DevicesModule } from '../devices/devices.module';
import { SettingsController } from './settings.controller';

@Module({
  imports: [EnvModule, AuthModule, DevicesModule],
  controllers: [SettingsController],
})
export class SettingsModule {}

