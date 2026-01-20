import { Injectable } from '@nestjs/common';
import type { EntityManager, EntityTarget, ObjectLiteral, Repository } from 'typeorm';

@Injectable()
export abstract class ITypeOrmService {
  abstract getRepository<T extends ObjectLiteral>(
    entity: EntityTarget<T>,
    manager?: EntityManager,
  ): Repository<T>;
  abstract getManager(): EntityManager;
  abstract transaction<T>(cb: (manager: EntityManager) => Promise<T>): Promise<T>;
}
