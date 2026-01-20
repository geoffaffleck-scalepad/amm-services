import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';

import { User } from '../db/entities/user.entity';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import type {
  UsersCreate,
  UsersListFilters,
  UsersListResult,
  UsersUpdate,
  UserWithDepartment,
} from './users.repository.interface';
import { IUsersRepository } from './users.repository.interface';

@Injectable()
export class UsersRepository extends IUsersRepository {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(User, manager);
  }

  async listWithDepartments(opts: UsersListFilters): Promise<UsersListResult> {
    const repo = this.getRepo();
    const qb = repo
      .createQueryBuilder('u')
      .leftJoin('departments', 'd', 'd.id = u.departmentId AND d.tenant_id = u.tenantId')
      .select(['u.id', 'u.username', 'u.departmentId'])
      .addSelect('d.name', 'department_name');
    qb.where('u.tenantId = :tenantId', { tenantId: opts.tenantId });
    if (opts.departmentId) {
      qb.andWhere('u.departmentId = :departmentId', { departmentId: opts.departmentId });
    }
    if (opts.q) {
      qb.andWhere('(u.id::text ILIKE :q OR u.username ILIKE :q)', { q: `%${opts.q}%` });
    }

    const totalCount = await qb.clone().getCount();

    if (opts.cursorId) {
      qb.andWhere('u.id > :cursorId', { cursorId: opts.cursorId });
    }

    const data = await qb
      .orderBy('u.id', 'ASC')
      .limit(opts.pageSize + 1)
      .getRawMany<{ u_id: string; u_username: string | null; u_departmentId: string | null; department_name: string | null }>();

    const hasMore = data.length > opts.pageSize;
    const rows = hasMore ? data.slice(0, opts.pageSize) : data;
    const nextCursor =
      hasMore && rows.length > 0
        ? { id: rows[rows.length - 1].u_id }
        : null;

    return {
      data: rows.map((row) => ({
        id: row.u_id,
        username: row.u_username,
        department_id: row.u_departmentId,
        department_name: row.department_name,
      })),
      totalCount,
      nextCursor,
    };
  }

  async getByTenantAndId(tenantId: string, id: string): Promise<User | null> {
    return this.getRepo().findOne({ where: { tenantId, id } });
  }

  async getWithDepartment(tenantId: string, id: string): Promise<UserWithDepartment> {
    const repo = this.getRepo();
    const row = await repo
      .createQueryBuilder('u')
      .leftJoin('departments', 'd', 'd.id = u.departmentId AND d.tenant_id = u.tenantId')
      .select(['u.id', 'u.username', 'u.departmentId'])
      .addSelect('d.name', 'department_name')
      .where('u.tenantId = :tenantId', { tenantId })
      .andWhere('u.id = :id', { id })
      .getRawOne<{
        u_id: string;
        u_username: string | null;
        u_departmentId: string | null;
        department_name: string | null;
      }>();

    if (!row) return null;
    return {
      id: row.u_id,
      username: row.u_username,
      department_id: row.u_departmentId,
      department_name: row.department_name,
    };
  }

  async update(tenantId: string, id: string, updates: UsersUpdate, updatedBy: string) {
    const repo = this.getRepo();
    const existing = await repo.findOne({ where: { tenantId, id } });
    if (!existing) return null;
    if (updates.departmentId !== undefined) existing.departmentId = updates.departmentId;
    if (updates.username !== undefined) existing.username = updates.username;
    existing.updatedBy = updatedBy;
    existing.updatedAt = new Date();
    return repo.save(existing);
  }

  async bulkAssignDepartment(
    tenantId: string,
    userIds: string[],
    departmentId: string,
    updatedBy: string,
  ) {
    const repo = this.getRepo();
    await repo
      .createQueryBuilder()
      .update(User)
      .set({ departmentId, updatedBy, updatedAt: () => 'NOW()' })
      .where('tenant_id = :tenantId', { tenantId })
      .andWhere('id = ANY(:ids)', { ids: userIds })
      .execute();
    return userIds.length;
  }

  async create(opts: UsersCreate, manager?: EntityManager): Promise<User> {
    const repo = this.getRepo(manager);
    const user = repo.create({
      id: randomUUID(),
      tenantId: opts.tenantId,
      userKey: opts.userKey,
      username: opts.username ?? null,
      departmentId: opts.departmentId ?? null,
      createdBy: opts.createdBy,
      updatedBy: opts.createdBy,
    });
    return repo.save(user);
  }
}
