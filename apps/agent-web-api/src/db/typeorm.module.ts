import { Module } from '@nestjs/common';

import { TypeOrmService } from './typeorm.service';
import { ITypeOrmService } from './typeorm.service.interface';

@Module({
  providers: [{ provide: ITypeOrmService, useClass: TypeOrmService }],
  exports: [ITypeOrmService],
})
export class TypeOrmModule {}
