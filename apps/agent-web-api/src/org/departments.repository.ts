import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';

import { Department } from '../db/entities/department.entity';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import type { DepartmentsCreate } from './departments.repository.interface';
import { IDepartmentsRepository } from './departments.repository.interface';

@Injectable()
export class DepartmentsRepository extends IDepartmentsRepository {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(Department, manager);
  }

  async create(opts: DepartmentsCreate, manager?: EntityManager): Promise<Department> {
    const repo = this.getRepo(manager);
    const dept = repo.create({
      id: randomUUID(),
      tenantId: opts.tenantId,
      name: opts.name,
      description: opts.description ?? null,
      createdBy: opts.createdBy,
      updatedBy: opts.createdBy,
    });
    return repo.save(dept);
  }

  async listByTenant(tenantId: string): Promise<Department[]> {
    return this.getRepo().find({
      where: { tenantId },
      order: { name: 'ASC', id: 'ASC' },
    });
  }

  async getByTenantAndId(tenantId: string, id: string): Promise<Department | null> {
    return this.getRepo().findOne({ where: { tenantId, id } });
  }

  async update(
    tenantId: string,
    id: string,
    updates: { name?: string; description?: string },
    updatedBy: string,
  ): Promise<Department | null> {
    const repo = this.getRepo();
    const existing = await repo.findOne({ where: { tenantId, id } });
    if (!existing) return null;
    if (updates.name !== undefined) existing.name = updates.name;
    if (updates.description !== undefined) existing.description = updates.description;
    existing.updatedBy = updatedBy;
    existing.updatedAt = new Date();
    return repo.save(existing);
  }

  async delete(tenantId: string, id: string): Promise<number> {
    const repo = this.getRepo();
    const res = await repo.delete({ tenantId, id });
    return res.affected ?? 0;
  }
}
