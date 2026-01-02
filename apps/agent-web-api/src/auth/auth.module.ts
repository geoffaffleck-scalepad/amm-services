import { Module } from '@nestjs/common';

import { DatabaseModule } from '../db/database.module';
import { EnvModule } from '../env/env.module';
import { AuthService } from './auth.service';
import { PartnerUsersRepository } from './partner-users.repository';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtVerifyOnlyGuard } from './jwt-verify-only.guard';
import { ScopeService } from './scope.service';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [EnvModule, DatabaseModule],
  providers: [
    AuthService,
    PartnerUsersRepository,
    JwtAuthGuard,
    JwtVerifyOnlyGuard,
    ScopeService,
    RolesGuard,
  ],
  exports: [
    AuthService,
    PartnerUsersRepository,
    JwtAuthGuard,
    JwtVerifyOnlyGuard,
    ScopeService,
    RolesGuard,
  ],
})
export class AuthModule {}
