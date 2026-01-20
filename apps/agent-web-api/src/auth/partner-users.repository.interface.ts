import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { AuthUser, Role } from './types';

export type PartnerUserUpsert = {
  id: string;
  cognito_id: string;
  name?: string | null;
  role: Role;
  partner_id: string | null;
  status: 'active' | 'inactive' | 'suspended';
  created_by: string | null;
  updated_by: string | null;
};

@Injectable()
export abstract class IPartnerUsersRepository {
  abstract getByCognitoId(cognitoId: string): Promise<AuthUser | null>;
  abstract upsert(row: PartnerUserUpsert, manager?: EntityManager): Promise<AuthUser>;
}
