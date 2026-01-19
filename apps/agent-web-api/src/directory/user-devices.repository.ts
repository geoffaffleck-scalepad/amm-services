import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';

import { UserDevice } from '../db/entities/user-device.entity';
import { TypeOrmService } from '../db/typeorm.service';

@Injectable()
export class UserDevicesRepository {
  constructor(private readonly typeorm: TypeOrmService) {}

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(UserDevice, manager);
  }

  async create(
    opts: {
      tenantId: string;
      userId: string;
      deviceId: string;
      createdBy: string | null;
    },
    manager?: EntityManager,
  ) {
    const repo = this.getRepo(manager);
    const row = repo.create({
      id: randomUUID(),
      tenantId: opts.tenantId,
      userId: opts.userId,
      deviceId: opts.deviceId,
      createdBy: opts.createdBy,
      updatedBy: opts.createdBy,
    });
    return repo.save(row);
  }
}
