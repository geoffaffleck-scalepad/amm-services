import { Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';
import type { AuthUser, Role } from './types';

type PartnerUserRow = {
  sub: string;
  role: Role;
  partner_id: string | null;
  status: 'active' | 'inactive' | 'suspended';
};

@Injectable()
export class PartnerUsersRepository {
  private readonly pool: Pool;
  private readonly table: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.table = safeIdentifier(env.get('DB_TABLE_PARTNER_USERS'));
  }

  async getBySub(sub: string): Promise<AuthUser | null> {
    const sql = `
      SELECT sub, role, partner_id, status
      FROM ${this.table}
      WHERE sub = $1
      LIMIT 1
    `;
    const res = await this.pool.query<PartnerUserRow>(sql, [sub]);
    if (res.rows.length === 0) return null;
    return res.rows[0];
  }

  async upsert(
    row: PartnerUserRow,
    client?: PoolClient,
  ): Promise<AuthUser> {
    const q = client ?? this.pool;
    const sql = `
      INSERT INTO ${this.table} (sub, role, partner_id, status)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (sub) DO UPDATE
      SET role = EXCLUDED.role,
          partner_id = EXCLUDED.partner_id,
          status = EXCLUDED.status
      RETURNING sub, role, partner_id, status
    `;
    const res = await q.query<PartnerUserRow>(sql, [
      row.sub,
      row.role,
      row.partner_id,
      row.status,
    ]);
    return res.rows[0];
  }
}
