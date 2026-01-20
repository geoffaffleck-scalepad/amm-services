import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { Partner } from '../db/entities/partner.entity';

export type PartnersCreate = {
  id?: string;
  name: string;
  status?: string | null;
  createdBy: string;
};

export type PartnersListFilters = {
  status?: string;
  q?: string;
  pageSize: number;
  cursorName?: string | null;
  cursorId?: string | null;
  limitToPartnerId?: string | null;
};

export type PartnersListResult = {
  data: Partner[];
  totalCount: number;
  nextCursor: { sort_key: string; id: string } | null;
};

@Injectable()
export abstract class IPartnersRepository {
  abstract create(opts: PartnersCreate, manager?: EntityManager): Promise<Partner>;
  abstract list(opts: PartnersListFilters): Promise<PartnersListResult>;
  abstract getById(id: string): Promise<Partner | null>;
  abstract update(
    id: string,
    updates: { name?: string; status?: string },
    updatedBy: string,
  ): Promise<Partner | null>;
}
