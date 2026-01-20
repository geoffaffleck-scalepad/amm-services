import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { Department } from '../db/entities/department.entity';

export type DepartmentsCreate = {
  tenantId: string;
  name: string;
  description?: string | null;
  createdBy: string;
};

@Injectable()
export abstract class IDepartmentsRepository {
  abstract create(opts: DepartmentsCreate, manager?: EntityManager): Promise<Department>;
  abstract listByTenant(tenantId: string): Promise<Department[]>;
  abstract getByTenantAndId(tenantId: string, id: string): Promise<Department | null>;
  abstract update(
    tenantId: string,
    id: string,
    updates: { name?: string; description?: string | null },
    updatedBy: string,
  ): Promise<Department | null>;
  abstract delete(tenantId: string, id: string): Promise<number>;
}
