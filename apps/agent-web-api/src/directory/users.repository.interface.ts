import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { User } from '../db/entities/user.entity';

export type UsersListFilters = {
  tenantId: string;
  departmentId?: string;
  q?: string;
  pageSize: number;
  cursorId?: string | null;
};

export type UsersListItem = {
  id: string;
  username: string | null;
  department_id: string | null;
  department_name: string | null;
};

export type UsersListResult = {
  data: UsersListItem[];
  totalCount: number;
  nextCursor: { id: string } | null;
};

export type UserWithDepartment = UsersListItem | null;

export type UsersUpdate = { departmentId?: string | null; username?: string | null };

export type UsersCreate = {
  tenantId: string;
  userKey: string;
  username?: string | null;
  departmentId?: string | null;
  createdBy: string | null;
};

@Injectable()
export abstract class IUsersRepository {
  abstract listWithDepartments(opts: UsersListFilters): Promise<UsersListResult>;
  abstract getByTenantAndId(tenantId: string, id: string): Promise<User | null>;
  abstract getWithDepartment(tenantId: string, id: string): Promise<UserWithDepartment>;
  abstract update(
    tenantId: string,
    id: string,
    updates: UsersUpdate,
    updatedBy: string,
  ): Promise<User | null>;
  abstract bulkAssignDepartment(
    tenantId: string,
    userIds: string[],
    departmentId: string,
    updatedBy: string,
  ): Promise<number>;
  abstract create(opts: UsersCreate, manager?: EntityManager): Promise<User>;
}
