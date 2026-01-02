import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { DebugController } from './debug.controller';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule],
  controllers: [DebugController],
})
export class DebugModule {}

