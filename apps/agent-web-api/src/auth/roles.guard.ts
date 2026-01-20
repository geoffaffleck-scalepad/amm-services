import { ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { ROLES_KEY } from './roles.decorator';
import { IRolesGuard } from './roles.guard.interface';
import { rolePrecedence } from './types';
import type { Role } from './types';

@Injectable()
export class RolesGuard extends IRolesGuard {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const user = req.authUser;
    if (!user) return false;

    const allowed = roles.some((r) => rolePrecedence(user.role) >= rolePrecedence(r));
    if (!allowed) throw new ForbiddenException('Insufficient role');
    return true;
  }
}

