import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { IEnvService } from '../env/env.service.interface';
import { IPartnerUsersRepository } from './partner-users.repository.interface';
import type { AuthUser } from './types';
import { IAuthService } from './auth.service.interface';

@Injectable()
export class AuthService extends IAuthService {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(
    env: IEnvService,
    private readonly partnerUsers: IPartnerUsersRepository,
  ) {
    super();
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
      });
      payload = verified.payload;
    } catch {
      throw new UnauthorizedException('Invalid token');
    }

    const tokenUse = typeof payload?.token_use === 'string' ? payload.token_use : null;
    if (tokenUse === 'id') {
      // ID tokens use `aud` for the app client ID.
      if (payload?.aud !== this.audience) {
        throw new UnauthorizedException('Invalid token');
      }
    } else if (tokenUse === 'access') {
      // Cognito access tokens commonly use `client_id` rather than `aud`.
      const clientId = typeof payload?.client_id === 'string' ? payload.client_id : null;
      const aud = typeof payload?.aud === 'string' ? payload.aud : null;
      if (clientId !== this.audience && aud !== this.audience) {
        throw new UnauthorizedException('Invalid token');
      }
    } else {
      throw new UnauthorizedException('Invalid token');
    }

    const cognitoId = typeof payload?.sub === 'string' ? payload.sub : null;
    if (!cognitoId) throw new UnauthorizedException('Missing sub');

    let partnerUser: AuthUser | null = null;
    try {
      partnerUser = await this.partnerUsers.getByCognitoId(cognitoId);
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
