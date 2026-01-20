import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';

import { IEnvService } from '../env/env.service.interface';
import { IDatabaseService } from './database.service.interface';

@Injectable()
export class DatabaseService extends IDatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(env: IEnvService) {
    super();
    this.pool = new Pool({
      connectionString: env.get('DATABASE_URL'),
      ssl: env.get('DATABASE_SSL') ? { rejectUnauthorized: false } : undefined,
      max: 10,
    });
  }

  getPool(): Pool {
    return this.pool;
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}

