import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class ReportsRepository {
  private readonly pool: Pool;
  readonly appActivityDepartmentTable: string;
  readonly appActivityTenantTable: string;
  readonly webActivityDepartmentTable: string;
  readonly webActivityTenantTable: string;
  readonly deptUsageTable: string;
  readonly departmentsTable: string;
  readonly applicationCatalogTable: string;
  readonly usersTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.appActivityDepartmentTable = safeIdentifier(env.get('DB_TABLE_APP_ACTIVITY_DEPT_DAILY'));
    this.appActivityTenantTable = safeIdentifier(env.get('DB_TABLE_APP_ACTIVITY_TENANT_DAILY'));
    this.webActivityDepartmentTable = safeIdentifier(env.get('DB_TABLE_WEB_ACTIVITY_DEPT_DAILY'));
    this.webActivityTenantTable = safeIdentifier(env.get('DB_TABLE_WEB_ACTIVITY_TENANT_DAILY'));
    this.deptUsageTable = safeIdentifier(env.get('DB_TABLE_DEPT_USAGE_DAILY'));
    this.departmentsTable = safeIdentifier(env.get('DB_TABLE_DEPARTMENTS'));
    this.applicationCatalogTable = safeIdentifier(env.get('DB_TABLE_APPLICATION_CATALOG'));
    this.usersTable = safeIdentifier(env.get('DB_TABLE_USERS'));
  }

  getPool(): Pool {
    return this.pool;
  }
}
