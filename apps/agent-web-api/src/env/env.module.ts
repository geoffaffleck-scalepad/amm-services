import { Module } from '@nestjs/common';

import { EnvService } from './env.service';
import { IEnvService } from './env.service.interface';

@Module({
  providers: [{ provide: IEnvService, useClass: EnvService }],
  exports: [IEnvService],
})
export class EnvModule {}

