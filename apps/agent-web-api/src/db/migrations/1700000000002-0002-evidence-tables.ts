import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0002EvidenceTables1700000000002
  implements MigrationInterface
{
  name = 'Migration0002EvidenceTables1700000000002';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0002_evidence_tables.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
