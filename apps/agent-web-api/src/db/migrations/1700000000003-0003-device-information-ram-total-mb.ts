import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0003DeviceInformationRamTotalMb1700000000003
  implements MigrationInterface
{
  name = 'Migration0003DeviceInformationRamTotalMb1700000000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0003_device_information_ram_total_mb.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
