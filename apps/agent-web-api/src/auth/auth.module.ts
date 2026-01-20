import { Module } from '@nestjs/common';

import { EnvModule } from '../env/env.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { AuthService } from './auth.service';
import { IAuthService } from './auth.service.interface';
import { PartnerUsersRepository } from './partner-users.repository';
import { IPartnerUsersRepository } from './partner-users.repository.interface';
import { JwtAuthGuardImpl } from './jwt-auth.guard';
import { IJwtAuthGuard } from './jwt-auth.guard.interface';
import { JwtVerifyOnlyGuard } from './jwt-verify-only.guard';
import { ScopeService } from './scope.service';
import { IScopeService } from './scope.service.interface';
import { RolesGuard } from './roles.guard';
import { IRolesGuard } from './roles.guard.interface';

@Module({
  imports: [EnvModule, TypeOrmModule],
  providers: [
    { provide: IAuthService, useClass: AuthService },
    { provide: IPartnerUsersRepository, useClass: PartnerUsersRepository },
    { provide: IJwtAuthGuard, useClass: JwtAuthGuardImpl },
    JwtVerifyOnlyGuard,
    { provide: IScopeService, useClass: ScopeService },
    { provide: IRolesGuard, useClass: RolesGuard },
  ],
  exports: [
    IAuthService,
    IPartnerUsersRepository,
    IJwtAuthGuard,
    JwtVerifyOnlyGuard,
    IScopeService,
    IRolesGuard,
  ],
})
export class AuthModule {}
