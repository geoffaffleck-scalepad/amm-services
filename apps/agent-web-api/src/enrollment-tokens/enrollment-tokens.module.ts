import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { PaginationHelper } from '../shared/pagination';
import { EnrollmentTokensController } from './enrollment-tokens.controller';
import { EnrollmentTokensRepository } from './enrollment-tokens.repository';
import { IEnrollmentTokensRepository } from './enrollment-tokens.repository.interface';

@Module({
  imports: [AuthModule, TypeOrmModule],
  controllers: [EnrollmentTokensController],
  providers: [
    { provide: IEnrollmentTokensRepository, useClass: EnrollmentTokensRepository },
    { provide: IPaginationHelper, useClass: PaginationHelper },
  ],
  exports: [IEnrollmentTokensRepository],
})
export class EnrollmentTokensModule {}
