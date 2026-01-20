import { Module } from '@nestjs/common';

import { DatabaseService } from './database.service';
import { IDatabaseService } from './database.service.interface';
import { EnvModule } from '../env/env.module';

@Module({
  imports: [EnvModule],
  providers: [{ provide: IDatabaseService, useClass: DatabaseService }],
  exports: [IDatabaseService],
})
export class DatabaseModule {}

