import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { randomUUID } from 'crypto';

import { OrgRepository } from '../org/org.repository';
import { PartnerUsersRepository } from '../auth/partner-users.repository';

function defaultPartnerNameFromEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf('@');
  if (at > 0 && at < trimmed.length - 1) {
    const domain = trimmed.slice(at + 1).trim();
    if (domain.length > 0) return domain;
  }
  return trimmed;
}

@Injectable()
export class SignupProvisioningService {
  constructor(
    private readonly org: OrgRepository,
    private readonly partnerUsers: PartnerUsersRepository,
  ) {}

  async provisionPartnerForNewUser(opts: {
    cognitoSub: string;
    email: string;
    partnerName?: string | null;
  }): Promise<{ partner_id: string }> {
    const partnerId = randomUUID();
    const partnerUserId = randomUUID();
    const name =
      typeof opts.partnerName === 'string' && opts.partnerName.trim().length > 0
        ? opts.partnerName.trim()
        : defaultPartnerNameFromEmail(opts.email);

    const client = await this.org.getPool().connect();
    try {
      await client.query('BEGIN');
      await this.partnerUsers.upsert(
        {
          id: partnerUserId,
          cognito_id: opts.cognitoSub,
          name: opts.email,
          role: 'partner_admin',
          partner_id: null,
          status: 'active',
          created_by: partnerUserId,
          updated_by: partnerUserId,
        },
        client,
      );
      await this.insertPartner(client, {
        id: partnerId,
        name,
        createdBy: partnerUserId,
      });
      await this.partnerUsers.upsert(
        {
          id: partnerUserId,
          cognito_id: opts.cognitoSub,
          name: opts.email,
          role: 'partner_admin',
          partner_id: partnerId,
          status: 'active',
          created_by: partnerUserId,
          updated_by: partnerUserId,
        },
        client,
      );
      await client.query('COMMIT');
      return { partner_id: partnerId };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  private async insertPartner(
    client: PoolClient,
    partner: { id: string; name: string; createdBy: string },
  ) {
    const sql = `
      INSERT INTO ${this.org.partnersTable} (id, name, status, created_by, updated_by)
      VALUES ($1, $2, 'active', $3, $3)
    `;
    await client.query(sql, [partner.id, partner.name, partner.createdBy]);
  }
}

