import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0001CoreTables1700000000001
  implements MigrationInterface
{
  name = 'Migration0001CoreTables1700000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0001_core_tables.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
