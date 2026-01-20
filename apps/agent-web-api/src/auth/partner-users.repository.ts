import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { AuthUser, Role } from './types';

import { PartnerUser } from '../db/entities/partner-user.entity';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import type { PartnerUserUpsert } from './partner-users.repository.interface';
import { IPartnerUsersRepository } from './partner-users.repository.interface';

@Injectable()
export class PartnerUsersRepository extends IPartnerUsersRepository {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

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

  async upsert(row: PartnerUserUpsert, manager?: EntityManager): Promise<AuthUser> {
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
