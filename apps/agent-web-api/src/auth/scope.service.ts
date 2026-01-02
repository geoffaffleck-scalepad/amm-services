import { Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';
import type { AuthUser } from './types';

@Injectable()
export class ScopeService {
  private readonly pool: Pool;
  private readonly partnersTable: string;
  private readonly tenantsTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.partnersTable = safeIdentifier(env.get('DB_TABLE_PARTNERS'));
    this.tenantsTable = safeIdentifier(env.get('DB_TABLE_TENANTS'));
  }

  assertPartnerInScope(user: AuthUser, partnerId: string): void {
    if (user.role === 'platform_admin') return;
    if (user.partner_id !== partnerId) {
      throw new NotFoundException('Partner not found');
    }
  }

  async assertTenantInScope(user: AuthUser, tenantId: string): Promise<void> {
    if (user.role === 'platform_admin') return;
    const sql = `
      SELECT 1
      FROM ${this.tenantsTable}
      WHERE id = $1 AND partner_id = $2
      LIMIT 1
    `;
    const res = await this.pool.query(sql, [tenantId, user.partner_id]);
    if (res.rows.length === 0) {
      throw new NotFoundException('Tenant not found');
    }
  }
}

