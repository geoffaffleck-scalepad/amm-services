import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { EntityManager, EntityTarget, ObjectLiteral, Repository } from 'typeorm';

import { AppDataSource } from './typeorm.data-source';
import { ITypeOrmService } from './typeorm.service.interface';

@Injectable()
export class TypeOrmService extends ITypeOrmService implements OnModuleInit, OnModuleDestroy {
  private readonly dataSource = AppDataSource;

  constructor() {
    super();
  }

  async onModuleInit() {
    if (!this.dataSource.isInitialized) {
      await this.dataSource.initialize();
    }
  }

  async onModuleDestroy() {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
    }
  }

  getRepository<T extends ObjectLiteral>(
    entity: EntityTarget<T>,
    manager?: EntityManager,
  ): Repository<T> {
    return manager ? manager.getRepository(entity) : this.dataSource.getRepository(entity);
  }

  getManager(): EntityManager {
    return this.dataSource.manager;
  }

  async transaction<T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(cb);
  }
}
