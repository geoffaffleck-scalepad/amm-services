import { Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class DevicesRepository {
  private readonly pool: Pool;
  readonly deviceInformationTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.deviceInformationTable = safeIdentifier(env.get('DB_TABLE_DEVICE_INFORMATION'));
  }

  getPool(): Pool {
    return this.pool;
  }

  async assertDeviceInTenant(tenantId: string, deviceId: string): Promise<void> {
    const sql = `
      SELECT 1
      FROM ${this.deviceInformationTable}
      WHERE tenant_id = $1 AND device_id = $2
      LIMIT 1
    `;
    const res = await this.pool.query(sql, [tenantId, deviceId]);
    if (res.rows.length === 0) throw new NotFoundException('Device not found');
  }
}
