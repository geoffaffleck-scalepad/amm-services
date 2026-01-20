import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { UserDevice } from '../db/entities/user-device.entity';

export type UserDevicesCreate = {
  tenantId: string;
  userId: string;
  deviceId: string;
  createdBy: string | null;
};

@Injectable()
export abstract class IUserDevicesRepository {
  abstract create(opts: UserDevicesCreate, manager?: EntityManager): Promise<UserDevice>;
}
