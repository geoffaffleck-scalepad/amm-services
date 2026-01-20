import { Injectable } from '@nestjs/common';

import type { Env } from './env.service';

@Injectable()
export abstract class IEnvService {
  abstract get<K extends keyof Env>(key: K): Env[K];
}
