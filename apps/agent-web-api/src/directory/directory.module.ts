import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { UsersController } from './users.controller';
import { DirectoryRepository } from './directory.repository';

@Module({
  imports: [EnvModule, DatabaseModule, AuthModule],
  controllers: [UsersController],
  providers: [DirectoryRepository],
})
export class DirectoryModule {}

