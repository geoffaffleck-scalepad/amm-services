import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { EnrollmentToken } from '../db/entities/enrollment-token.entity';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import type {
  EnrollmentTokenCreate,
  EnrollmentTokensListFilters,
  EnrollmentTokensListResult,
} from './enrollment-tokens.repository.interface';
import { IEnrollmentTokensRepository } from './enrollment-tokens.repository.interface';

@Injectable()
export class EnrollmentTokensRepository extends IEnrollmentTokensRepository {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(EnrollmentToken, manager);
  }

  async create(
    data: EnrollmentTokenCreate,
    manager?: EntityManager,
  ): Promise<EnrollmentToken> {
    const repo = this.getRepo(manager);
    const token = repo.create({
      id: data.id,
      tenantId: data.tenantId,
      partnerId: data.partnerId,
      siteId: data.siteId ?? null,
      description: data.description ?? '',
      tokenHash: data.tokenHash,
      tokenPreview: data.tokenPreview ?? null,
      maxUses: data.maxUses ?? null,
      remainingUses: data.remainingUses ?? null,
      expiresAtUtc: data.expiresAtUtc ?? null,
      status: data.status ?? 'active',
      createdBy: data.createdBy ?? null,
      updatedBy: data.updatedBy ?? null,
    });
    return repo.save(token);
  }

  async list(filters: EnrollmentTokensListFilters): Promise<EnrollmentTokensListResult> {
    const repo = this.getRepo();
    const now = new Date();
    const qb = repo
      .createQueryBuilder('t')
      .where('t.tenantId = :tenantId', { tenantId: filters.tenantId })
      .andWhere('(t.expiresAtUtc IS NULL OR t.expiresAtUtc > :now)', { now });

    if (filters.partnerId) {
      qb.andWhere('t.partnerId = :partnerId', { partnerId: filters.partnerId });
    }

    const totalCount = await qb.clone().getCount();

    if (filters.cursorCreatedAt && filters.cursorId) {
      qb.andWhere('(t.createdAt, t.id) < (:cursorCreatedAt, :cursorId)', {
        cursorCreatedAt: filters.cursorCreatedAt,
        cursorId: filters.cursorId,
      });
    }

    const data = await qb
      .orderBy('t.createdAt', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .limit(filters.pageSize + 1)
      .getMany();

    const hasMore = data.length > filters.pageSize;
    const rows = hasMore ? data.slice(0, filters.pageSize) : data;
    const last = rows[rows.length - 1];
    const nextCursor =
      hasMore && last
        ? {
            sort_key: last.createdAt ? last.createdAt.getTime() : 0,
            id: last.id,
          }
        : null;

    return { data: rows, totalCount, nextCursor };
  }
}
