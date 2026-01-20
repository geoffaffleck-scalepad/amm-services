import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { Tenant } from '../db/entities/tenant.entity';

export type TenantsCreate = {
  partnerId: string;
  name: string;
  status?: string | null;
  config?: Record<string, unknown> | null;
  createdBy: string;
};

export type TenantsListFilters = {
  partnerId: string;
  status?: string;
  q?: string;
  pageSize: number;
  cursorName?: string | null;
  cursorId?: string | null;
};

export type TenantsListResult = {
  data: Tenant[];
  totalCount: number;
  nextCursor: { sort_key: string; id: string } | null;
};

@Injectable()
export abstract class ITenantsRepository {
  abstract create(opts: TenantsCreate, manager?: EntityManager): Promise<Tenant>;
  abstract list(opts: TenantsListFilters): Promise<TenantsListResult>;
  abstract getById(id: string): Promise<Tenant | null>;
  abstract existsForPartner(tenantId: string, partnerId: string): Promise<boolean>;
  abstract update(
    id: string,
    updates: { name?: string; status?: string; config?: Record<string, unknown> },
    updatedBy: string,
  ): Promise<Tenant | null>;
}
