import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';

import { PartnersRepository } from '../org/partners.repository';
import { PartnerUsersRepository } from '../auth/partner-users.repository';
import { TypeOrmService } from '../db/typeorm.service';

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
    private readonly partners: PartnersRepository,
    private readonly partnerUsers: PartnerUsersRepository,
    private readonly typeorm: TypeOrmService,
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

    await this.typeorm.transaction(async (manager) => {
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
        manager,
      );
      await this.partners.create(
        {
          id: partnerId,
          name,
          status: 'active',
          createdBy: partnerUserId,
        },
        manager,
      );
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
        manager,
      );
    });
    return { partner_id: partnerId };
  }

  // Creation now handled via PartnersRepository.
}

