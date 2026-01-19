import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0004EnrollmentTokensTokenPreview1700000000004
  implements MigrationInterface
{
  name = 'Migration0004EnrollmentTokensTokenPreview1700000000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0004_enrollment_tokens_token_preview.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
