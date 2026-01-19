import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';

import { Tenant } from '../db/entities/tenant.entity';
import { TypeOrmService } from '../db/typeorm.service';

@Injectable()
export class TenantsRepository {
  constructor(private readonly typeorm: TypeOrmService) {}

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(Tenant, manager);
  }

  async create(
    opts: {
      partnerId: string;
      name: string;
      status?: string | null;
      config?: Record<string, unknown> | null;
      createdBy: string;
    },
    manager?: EntityManager,
  ) {
    const repo = this.getRepo(manager);
    const tenant = repo.create({
      id: randomUUID(),
      partnerId: opts.partnerId,
      name: opts.name,
      status: opts.status ?? 'active',
      config: opts.config ?? {},
      createdBy: opts.createdBy,
      updatedBy: opts.createdBy,
    });
    return repo.save(tenant);
  }

  async list(opts: {
    partnerId: string;
    status?: string;
    q?: string;
    pageSize: number;
    cursorName?: string | null;
    cursorId?: string | null;
  }) {
    const repo = this.getRepo();
    const qb = repo.createQueryBuilder('t');

    qb.andWhere('t.partnerId = :partnerId', { partnerId: opts.partnerId });
    if (opts.status) {
      qb.andWhere('t.status = :status', { status: opts.status });
    }
    if (opts.q) {
      qb.andWhere('t.name ILIKE :q', { q: `%${opts.q}%` });
    }
    const totalCount = await qb.clone().getCount();

    if (opts.cursorName && opts.cursorId) {
      qb.andWhere('(t.name, t.id) > (:cursorName, :cursorId)', {
        cursorName: opts.cursorName,
        cursorId: opts.cursorId,
      });
    }
    const data = await qb
      .orderBy('t.name', 'ASC')
      .addOrderBy('t.id', 'ASC')
      .limit(opts.pageSize + 1)
      .getMany();

    const hasMore = data.length > opts.pageSize;
    const rows = hasMore ? data.slice(0, opts.pageSize) : data;
    const nextCursor =
      hasMore && rows.length > 0
        ? { sort_key: rows[rows.length - 1].name, id: rows[rows.length - 1].id }
        : null;

    return { data: rows, totalCount, nextCursor };
  }

  async getById(id: string) {
    return this.getRepo().findOne({ where: { id } });
  }

  async existsForPartner(tenantId: string, partnerId: string): Promise<boolean> {
    const repo = this.getRepo();
    const count = await repo.count({ where: { id: tenantId, partnerId } });
    return count > 0;
  }

  async update(
    id: string,
    updates: { name?: string; status?: string; config?: Record<string, unknown> },
    updatedBy: string,
  ) {
    const repo = this.getRepo();
    const existing = await repo.findOne({ where: { id } });
    if (!existing) return null;
    if (updates.name !== undefined) existing.name = updates.name;
    if (updates.status !== undefined) existing.status = updates.status;
    if (updates.config !== undefined) existing.config = updates.config;
    existing.updatedBy = updatedBy;
    existing.updatedAt = new Date();
    return repo.save(existing);
  }
}
