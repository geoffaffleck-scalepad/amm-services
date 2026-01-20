import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

import { IAuthService } from './auth.service.interface';
import { IJwtAuthGuard } from './jwt-auth.guard.interface';
import type { AuthUser } from './types';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthUser;
  }
}

@Injectable()
export class JwtAuthGuardImpl extends IJwtAuthGuard {
  constructor(private readonly auth: IAuthService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.header('authorization');
    if (!header) throw new UnauthorizedException('Missing Authorization');
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Invalid Authorization header');
    }
    req.authUser = await this.auth.authenticateBearerToken(token);
    return true;
  }
}

