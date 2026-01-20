import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { AuthUser, Role } from './types';

import { PartnerUser } from '../db/entities/partner-user.entity';
import { TypeOrmService } from '../db/typeorm.service';

@Injectable()
export class PartnerUsersRepository {
  constructor(private readonly typeorm: TypeOrmService) {}

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(PartnerUser, manager);
  }

  async getByCognitoId(cognitoId: string): Promise<AuthUser | null> {
    const row = await this.getRepo().findOne({ where: { cognitoId } });
    if (!row) return null;
    return {
      partner_user_id: row.id,
      sub: row.cognitoId,
      role: row.role as Role,
      partner_id: row.partnerId,
      status: row.status as AuthUser['status'],
    };
  }

  async upsert(
    row: {
      id: string;
      cognito_id: string;
      name?: string | null;
      role: Role;
      partner_id: string | null;
      status: 'active' | 'inactive' | 'suspended';
      created_by: string | null;
      updated_by: string | null;
    },
    manager?: EntityManager,
  ): Promise<AuthUser> {
    const repo = this.getRepo(manager);
    const existing = await repo.findOne({ where: { cognitoId: row.cognito_id } });
    if (!existing) {
      await repo.insert({
        id: row.id,
        cognitoId: row.cognito_id,
        name: row.name ?? null,
        role: row.role,
        partnerId: row.partner_id,
        status: row.status,
        createdBy: row.created_by,
        updatedBy: row.updated_by,
        updatedAt: new Date(),
      });
    } else {
      await repo.update(
        { cognitoId: row.cognito_id },
        {
          name: row.name ?? null,
          role: row.role,
          partnerId: row.partner_id,
          status: row.status,
          updatedBy: row.updated_by,
          updatedAt: new Date(),
        },
      );
    }
    const saved = await repo.findOneOrFail({ where: { cognitoId: row.cognito_id } });
    return {
      partner_user_id: saved.id,
      sub: saved.cognitoId,
      role: saved.role as Role,
      partner_id: saved.partnerId,
      status: saved.status as AuthUser['status'],
    };
  }
}
