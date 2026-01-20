import { Module } from '@nestjs/common';

import { EnvModule } from '../env/env.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { AuthService } from './auth.service';
import { PartnerUsersRepository } from './partner-users.repository';
import { JwtAuthGuardImpl } from './jwt-auth.guard';
import { IJwtAuthGuard } from './jwt-auth.guard.interface';
import { JwtVerifyOnlyGuard } from './jwt-verify-only.guard';
import { ScopeService } from './scope.service';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [EnvModule, TypeOrmModule],
  providers: [
    AuthService,
    PartnerUsersRepository,
    { provide: IJwtAuthGuard, useClass: JwtAuthGuardImpl },
    JwtVerifyOnlyGuard,
    ScopeService,
    RolesGuard,
  ],
  exports: [
    AuthService,
    PartnerUsersRepository,
    IJwtAuthGuard,
    JwtVerifyOnlyGuard,
    ScopeService,
    RolesGuard,
  ],
})
export class AuthModule {}
