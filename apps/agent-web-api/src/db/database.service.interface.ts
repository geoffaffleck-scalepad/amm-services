import { Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

@Injectable()
export abstract class IDatabaseService {
  abstract getPool(): Pool;
}
