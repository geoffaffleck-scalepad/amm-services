import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0006InstalledSoftwareAggregates1700000000006
  implements MigrationInterface
{
  name = 'Migration0006InstalledSoftwareAggregates1700000000006';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0006_installed_software_aggregates.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
