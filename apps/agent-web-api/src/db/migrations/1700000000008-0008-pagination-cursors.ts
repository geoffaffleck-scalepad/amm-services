import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0008PaginationCursors1700000000008
  implements MigrationInterface
{
  name = 'Migration0008PaginationCursors1700000000008';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0008_pagination_cursors.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
