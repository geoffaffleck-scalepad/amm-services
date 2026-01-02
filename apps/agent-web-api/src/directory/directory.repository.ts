import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class DirectoryRepository {
  private readonly pool: Pool;
  readonly usersTable: string;
  readonly departmentsTable: string;
  readonly userDepartmentHistoryTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.usersTable = safeIdentifier(env.get('DB_TABLE_USERS'));
    this.departmentsTable = safeIdentifier(env.get('DB_TABLE_DEPARTMENTS'));
    this.userDepartmentHistoryTable = safeIdentifier(
      env.get('DB_TABLE_USER_DEPARTMENT_HISTORY'),
    );
  }

  getPool(): Pool {
    return this.pool;
  }
}

