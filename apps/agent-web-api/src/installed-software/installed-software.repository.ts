import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class InstalledSoftwareRepository {
  private readonly pool: Pool;
  readonly installedSoftwareDeviceAppsTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.installedSoftwareDeviceAppsTable = safeIdentifier(
      env.get('DB_TABLE_INSTALLED_SOFTWARE_DEVICE_APPS'),
    );
  }

  getPool(): Pool {
    return this.pool;
  }
}

