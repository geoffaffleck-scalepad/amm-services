import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { EnvModule } from '../env/env.module';
import { TokenProxyController } from './token-proxy.controller';
import { TokenProxyService } from './token-proxy.service';

@Module({
  imports: [EnvModule, AuthModule],
  controllers: [TokenProxyController],
  providers: [TokenProxyService],
})
export class TokenProxyModule {}

