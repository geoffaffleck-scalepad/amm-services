import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { EnvService } from '../env/env.service';
import { PartnerUsersRepository } from './partner-users.repository';
import type { AuthUser } from './types';

@Injectable()
export class AuthService {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(
    env: EnvService,
    private readonly partnerUsers: PartnerUsersRepository,
  ) {
    this.issuer = env.get('COGNITO_ISSUER');
    this.audience = env.get('COGNITO_AUDIENCE');
    const jwksUrl = new URL(`${this.issuer}/.well-known/jwks.json`);
    this.jwks = createRemoteJWKSet(jwksUrl);
  }

  async authenticateBearerToken(token: string): Promise<AuthUser> {
    let payload: any;
    try {
      const verified = await jwtVerify(token, this.jwks, {
        issuer: this.issuer,
        audience: this.audience,
      });
      payload = verified.payload;
    } catch {
      throw new UnauthorizedException('Invalid token');
    }

    const sub = typeof payload?.sub === 'string' ? payload.sub : null;
    if (!sub) throw new UnauthorizedException('Missing sub');

    let partnerUser: AuthUser | null = null;
    try {
      partnerUser = await this.partnerUsers.getBySub(sub);
    } catch (err: any) {
      // If the DB is unavailable (bad password, network, etc.) we want a stable
      // error for all protected endpoints rather than an opaque 500.
      throw new ServiceUnavailableException({
        message: 'Database unavailable',
        details: { code: typeof err?.code === 'string' ? err.code : undefined },
      });
    }
    if (!partnerUser) {
      // Treat missing admin mapping as unauthenticated for the UI.
      throw new UnauthorizedException('User not provisioned');
    }
    if (partnerUser.status !== 'active') {
      throw new UnauthorizedException('User inactive');
    }
    if (partnerUser.role !== 'platform_admin' && !partnerUser.partner_id) {
      throw new UnauthorizedException('Missing partner scope');
    }
    return partnerUser;
  }
}
