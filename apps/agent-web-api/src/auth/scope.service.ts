import { Injectable, NotFoundException } from '@nestjs/common';
import { TypeOrmService } from '../db/typeorm.service';
import { Tenant } from '../db/entities/tenant.entity';
import type { AuthUser } from './types';

@Injectable()
export class ScopeService {
  constructor(private readonly typeorm: TypeOrmService) {}

  assertPartnerInScope(user: AuthUser, partnerId: string): void {
    if (user.role === 'platform_admin') return;
    if (user.partner_id !== partnerId) {
      throw new NotFoundException('Partner not found');
    }
  }

  async assertTenantInScope(user: AuthUser, tenantId: string): Promise<void> {
    if (user.role === 'platform_admin') return;
    const repo = this.typeorm.getRepository(Tenant);
    const count = await repo.count({ where: { id: tenantId, partnerId: user.partner_id } });
    if (count === 0) {
      throw new NotFoundException('Tenant not found');
    }
  }
}

