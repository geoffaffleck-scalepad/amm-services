import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class SettingsRepository {
  private readonly pool: Pool;
  readonly deviceInformationTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.deviceInformationTable = safeIdentifier(env.get('DB_TABLE_DEVICE_INFORMATION'));
  }

  getPool(): Pool {
    return this.pool;
  }
}

