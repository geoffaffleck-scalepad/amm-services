import { Injectable, NotFoundException } from '@nestjs/common';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import { Tenant } from '../db/entities/tenant.entity';
import { IScopeService } from './scope.service.interface';
import type { AuthUser } from './types';

@Injectable()
export class ScopeService extends IScopeService {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

  assertPartnerInScope(user: AuthUser, partnerId: string): void {
    if (user.role === 'platform_admin') return;
    if (user.partner_id !== partnerId) {
      throw new NotFoundException('Partner not found');
    }
  }

  async assertTenantInScope(user: AuthUser, tenantId: string): Promise<void> {
    if (user.role === 'platform_admin') return;
    if (!user.partner_id) {
      throw new NotFoundException('Tenant not found');
    }
    const repo = this.typeorm.getRepository(Tenant);
    const count = await repo.count({ where: { id: tenantId, partnerId: user.partner_id } });
    if (count === 0) {
      throw new NotFoundException('Tenant not found');
    }
  }
}

