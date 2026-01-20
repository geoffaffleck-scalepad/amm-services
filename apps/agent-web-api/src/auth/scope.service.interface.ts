import { Injectable } from '@nestjs/common';

import type { AuthUser } from './types';

@Injectable()
export abstract class IScopeService {
  abstract assertPartnerInScope(user: AuthUser, partnerId: string): void;
  abstract assertTenantInScope(user: AuthUser, tenantId: string): Promise<void>;
}
