import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class OrgRepository {
  private readonly pool: Pool;
  readonly partnersTable: string;
  readonly tenantsTable: string;
  readonly departmentsTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.partnersTable = safeIdentifier(env.get('DB_TABLE_PARTNERS'));
    this.tenantsTable = safeIdentifier(env.get('DB_TABLE_TENANTS'));
    this.departmentsTable = safeIdentifier(env.get('DB_TABLE_DEPARTMENTS'));
  }

  getPool(): Pool {
    return this.pool;
  }
}

