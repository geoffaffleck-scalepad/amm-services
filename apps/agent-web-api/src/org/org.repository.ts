import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { IDatabaseService } from '../db/database.service.interface';
import { IEnvService } from '../env/env.service.interface';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class OrgRepository {
  private readonly pool: Pool;
  readonly partnersTable: string;
  readonly tenantsTable: string;
  readonly departmentsTable: string;

  constructor(db: IDatabaseService, env: IEnvService) {
    this.pool = db.getPool();
    this.partnersTable = safeIdentifier(env.get('DB_TABLE_PARTNERS'));
    this.tenantsTable = safeIdentifier(env.get('DB_TABLE_TENANTS'));
    this.departmentsTable = safeIdentifier(env.get('DB_TABLE_DEPARTMENTS'));
  }

  getPool(): Pool {
    return this.pool;
  }
}

