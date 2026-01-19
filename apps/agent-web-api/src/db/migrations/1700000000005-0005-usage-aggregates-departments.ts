import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0005UsageAggregatesDepartments1700000000005
  implements MigrationInterface
{
  name = 'Migration0005UsageAggregatesDepartments1700000000005';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0005_usage_aggregates_departments.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
