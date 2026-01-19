import { Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';
import type { AuthUser, Role } from './types';

type PartnerUserRow = {
  id: string;
  cognito_id: string;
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

  async getByCognitoId(cognitoId: string): Promise<AuthUser | null> {
    const sql = `
      SELECT id, cognito_id, role, partner_id, status
      FROM ${this.table}
      WHERE cognito_id = $1
      LIMIT 1
    `;
    const res = await this.pool.query<PartnerUserRow>(sql, [cognitoId]);
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      partner_user_id: row.id,
      sub: row.cognito_id,
      role: row.role,
      partner_id: row.partner_id,
      status: row.status,
    };
  }

  async upsert(
    row: {
      id: string;
      cognito_id: string;
      name?: string | null;
      role: Role;
      partner_id: string | null;
      status: 'active' | 'inactive' | 'suspended';
      created_by: string | null;
      updated_by: string | null;
    },
    client?: PoolClient,
  ): Promise<AuthUser> {
    const q = client ?? this.pool;
    const sql = `
      INSERT INTO ${this.table} (id, cognito_id, name, role, partner_id, status, created_by, updated_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (cognito_id) DO UPDATE
      SET name = COALESCE(EXCLUDED.name, ${this.table}.name),
          role = EXCLUDED.role,
          partner_id = EXCLUDED.partner_id,
          status = EXCLUDED.status,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()
      RETURNING id, cognito_id, role, partner_id, status
    `;
    const res = await q.query<PartnerUserRow>(sql, [
      row.id,
      row.cognito_id,
      row.name ?? null,
      row.role,
      row.partner_id,
      row.status,
      row.created_by,
      row.updated_by,
    ]);
    const saved = res.rows[0];
    return {
      partner_user_id: saved.id,
      sub: saved.cognito_id,
      role: saved.role,
      partner_id: saved.partner_id,
      status: saved.status,
    };
  }
}
