import { Injectable } from '@nestjs/common';

import type { AuthUser } from './types';

@Injectable()
export abstract class IAuthService {
  abstract authenticateBearerToken(token: string): Promise<AuthUser>;
}
