import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { HealthModule } from './health/health.module';
import { DatabaseModule } from './db/database.module';
import { AuthModule } from './auth/auth.module';
import { OrgModule } from './org/org.module';
import { DirectoryModule } from './directory/directory.module';
import { DevicesModule } from './devices/devices.module';
import { SettingsModule } from './settings/settings.module';
import { EnrollmentTokensModule } from './enrollment-tokens/enrollment-tokens.module';
import { EnvModule } from './env/env.module';
import { CognitoAuthModule } from './cognito-auth/cognito-auth.module';
import { DebugModule } from './debug/debug.module';
import { AgentDownloadsModule } from './agent-downloads/agent-downloads.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EnvModule,
    DatabaseModule,
    AuthModule,
    CognitoAuthModule,
    HealthModule,
    OrgModule,
    DirectoryModule,
    DevicesModule,
    SettingsModule,
    EnrollmentTokensModule,
    DebugModule,
    AgentDownloadsModule,
  ],
})
export class AppModule {}
