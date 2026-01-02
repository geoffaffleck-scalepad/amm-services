import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Request } from 'express';

import { EnvService } from '../env/env.service';

declare module 'express-serve-static-core' {
  interface Request {
    jwtPayload?: any;
  }
}

/**
 * Verifies the Cognito JWT signature/iss/aud and attaches the raw payload to the request.
 *
 * This intentionally does NOT perform DB-based provisioning checks. It's meant for
 * endpoints that help diagnose DB connectivity/auth bootstrap issues.
 */
@Injectable()
export class JwtVerifyOnlyGuard implements CanActivate {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(env: EnvService) {
    this.issuer = env.get('COGNITO_ISSUER');
    this.audience = env.get('COGNITO_AUDIENCE');
    const jwksUrl = new URL(`${this.issuer}/.well-known/jwks.json`);
    this.jwks = createRemoteJWKSet(jwksUrl);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.header('authorization');
    if (!header) throw new UnauthorizedException('Missing Authorization');
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Invalid Authorization header');
    }

    try {
      const verified = await jwtVerify(token, this.jwks, {
        issuer: this.issuer,
        audience: this.audience,
      });
      req.jwtPayload = verified.payload;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid token');
    }
  }
}

