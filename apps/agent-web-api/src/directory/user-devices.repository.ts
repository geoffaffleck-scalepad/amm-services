import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';

import { UserDevice } from '../db/entities/user-device.entity';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import type { UserDevicesCreate } from './user-devices.repository.interface';
import { IUserDevicesRepository } from './user-devices.repository.interface';

@Injectable()
export class UserDevicesRepository extends IUserDevicesRepository {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(UserDevice, manager);
  }

  async create(opts: UserDevicesCreate, manager?: EntityManager): Promise<UserDevice> {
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
