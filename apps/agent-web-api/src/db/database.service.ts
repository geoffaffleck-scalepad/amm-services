import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';

import { EnvService } from '../env/env.service';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(env: EnvService) {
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

