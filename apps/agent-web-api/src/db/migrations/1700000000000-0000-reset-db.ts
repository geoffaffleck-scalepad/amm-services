import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0000ResetDb1700000000000 implements MigrationInterface {
  name = 'Migration0000ResetDb1700000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0000_reset_db.sql');
  }

  async down(): Promise<void> {
    // No-op: destructive reset is not reversible.
  }
}
