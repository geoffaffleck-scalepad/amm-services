import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';

import { Partner } from '../db/entities/partner.entity';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import type { PartnersCreate, PartnersListFilters, PartnersListResult } from './partners.repository.interface';
import { IPartnersRepository } from './partners.repository.interface';

@Injectable()
export class PartnersRepository extends IPartnersRepository {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(Partner, manager);
  }

  async create(opts: PartnersCreate, manager?: EntityManager): Promise<Partner> {
    const repo = this.getRepo(manager);
    const partner = repo.create({
      id: opts.id ?? randomUUID(),
      name: opts.name,
      status: opts.status ?? 'active',
      createdBy: opts.createdBy,
      updatedBy: opts.createdBy,
    });
    return repo.save(partner);
  }

  async list(opts: PartnersListFilters): Promise<PartnersListResult> {
    const repo = this.getRepo();
    const qb = repo.createQueryBuilder('p');

    if (opts.status) {
      qb.andWhere('p.status = :status', { status: opts.status });
    }
    if (opts.q) {
      qb.andWhere('p.name ILIKE :q', { q: `%${opts.q}%` });
    }
    if (opts.limitToPartnerId) {
      qb.andWhere('p.id = :partnerId', { partnerId: opts.limitToPartnerId });
    }
    const countQb = qb.clone();
    const totalCount = await countQb.getCount();

    if (opts.cursorName && opts.cursorId) {
      qb.andWhere('(p.name, p.id) > (:cursorName, :cursorId)', {
        cursorName: opts.cursorName,
        cursorId: opts.cursorId,
      });
    }

    const data = await qb
      .orderBy('p.name', 'ASC')
      .addOrderBy('p.id', 'ASC')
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

  async getById(id: string): Promise<Partner | null> {
    return this.getRepo().findOne({ where: { id } });
  }

  async update(
    id: string,
    updates: { name?: string; status?: string },
    updatedBy: string,
  ): Promise<Partner | null> {
    const repo = this.getRepo();
    const existing = await repo.findOne({ where: { id } });
    if (!existing) return null;
    if (updates.name !== undefined) existing.name = updates.name;
    if (updates.status !== undefined) existing.status = updates.status;
    existing.updatedBy = updatedBy;
    existing.updatedAt = new Date();
    return repo.save(existing);
  }
}
