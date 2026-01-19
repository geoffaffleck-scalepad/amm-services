import { MigrationInterface, QueryRunner } from 'typeorm';

import { runSqlFile } from '../migration-utils';

export class Migration0007DevicesClientDeviceIdUnique1700000000007
  implements MigrationInterface
{
  name = 'Migration0007DevicesClientDeviceIdUnique1700000000007';

  async up(queryRunner: QueryRunner): Promise<void> {
    await runSqlFile(queryRunner, '0007_devices_client_device_id_unique.sql');
  }

  async down(): Promise<void> {
    // No-op: migrations are forward-only and SQL files are idempotent.
  }
}
