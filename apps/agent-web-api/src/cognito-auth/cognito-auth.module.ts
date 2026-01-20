import { Module } from '@nestjs/common';

import { EnvModule } from '../env/env.module';
import { AuthModule } from '../auth/auth.module';
import { OrgModule } from '../org/org.module';
import { TypeOrmModule } from '../db/typeorm.module';
import { EnrollmentTokensModule } from '../enrollment-tokens/enrollment-tokens.module';
import { CognitoAuthController } from './cognito-auth.controller';
import { CognitoAuthService } from './cognito-auth.service';
import { SignupProvisioningService } from './signup-provisioning.service';

@Module({
  imports: [EnvModule, OrgModule, AuthModule, TypeOrmModule, EnrollmentTokensModule],
  controllers: [CognitoAuthController],
  providers: [CognitoAuthService, SignupProvisioningService],
})
export class CognitoAuthModule {}
