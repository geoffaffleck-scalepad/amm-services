import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { DatabaseService } from '../db/database.service';
import { EnvService } from '../env/env.service';
import { safeIdentifier } from '../shared/sql';

@Injectable()
export class SettingsRepository {
  private readonly pool: Pool;
  readonly deviceInformationTable: string;
  readonly deviceSettingsDailyTable: string;
  readonly userSettingsDailyTable: string;

  constructor(db: DatabaseService, env: EnvService) {
    this.pool = db.getPool();
    this.deviceInformationTable = safeIdentifier(env.get('DB_TABLE_DEVICE_INFORMATION'));
    this.deviceSettingsDailyTable = safeIdentifier(env.get('DB_TABLE_DEVICE_SETTINGS_DAILY'));
    this.userSettingsDailyTable = safeIdentifier(env.get('DB_TABLE_USER_SETTINGS_DAILY'));
  }

  getPool(): Pool {
    return this.pool;
  }
}

