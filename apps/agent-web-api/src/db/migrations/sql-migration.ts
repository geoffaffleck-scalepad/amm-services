import { readFileSync } from 'fs';
import { resolve } from 'path';
import { QueryRunner } from 'typeorm';

const migrationsDir = resolve(__dirname, '../../../db/migrations');

export async function runSqlFile(
  queryRunner: QueryRunner,
  filename: string,
): Promise<void> {
  const sql = readFileSync(resolve(migrationsDir, filename), 'utf8');
  await queryRunner.query(sql);
}
