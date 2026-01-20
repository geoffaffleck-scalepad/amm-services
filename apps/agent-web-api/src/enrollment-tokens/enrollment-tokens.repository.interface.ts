import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { EnrollmentToken } from '../db/entities/enrollment-token.entity';

export type EnrollmentTokenCreate = {
  id: string;
  tenantId: string;
  partnerId: string;
  siteId?: string | null;
  description?: string | null;
  tokenHash: string;
  tokenPreview?: string | null;
  maxUses?: number | null;
  remainingUses?: number | null;
  expiresAtUtc?: Date | null;
  status?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
};

export type EnrollmentTokensListFilters = {
  tenantId: string;
  partnerId?: string | null;
  pageSize: number;
  cursorCreatedAt?: Date | null;
  cursorId?: string | null;
};

export type EnrollmentTokensListResult = {
  data: EnrollmentToken[];
  totalCount: number;
  nextCursor: { sort_key: number; id: string } | null;
};

@Injectable()
export abstract class IEnrollmentTokensRepository {
  abstract create(
    data: EnrollmentTokenCreate,
    manager?: EntityManager,
  ): Promise<EnrollmentToken>;
  abstract list(
    filters: EnrollmentTokensListFilters,
  ): Promise<EnrollmentTokensListResult>;
}
