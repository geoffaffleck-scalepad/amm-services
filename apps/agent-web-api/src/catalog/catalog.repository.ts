import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class CatalogRepository {
  private readonly pool: Pool;
  readonly applicationCatalogTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.applicationCatalogTable = safeIdentifier(env.get('DB_TABLE_APPLICATION_CATALOG'));
  }

  getPool(): Pool {
    return this.pool;
  }
}

