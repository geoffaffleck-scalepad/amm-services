import { DataSource } from 'typeorm';

import { EnvService } from '../env/env.service';

const env = new EnvService();

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: env.get('DATABASE_URL'),
  ssl: env.get('DATABASE_SSL') ? { rejectUnauthorized: false } : undefined,
  migrationsTableName: 'typeorm_migrations',
  migrations: [__dirname + '/migrations/*.{ts,js}'],
});
