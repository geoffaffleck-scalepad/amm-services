import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';

import { PartnersRepository } from '../org/partners.repository';
import { PartnerUsersRepository } from '../auth/partner-users.repository';
import { TypeOrmService } from '../db/typeorm.service';
import { TenantsRepository } from '../org/tenants.repository';
import { IEnrollmentTokensRepository } from '../enrollment-tokens/enrollment-tokens.repository.interface';

function defaultPartnerNameFromEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf('@');
  if (at > 0 && at < trimmed.length - 1) {
    const domain = trimmed.slice(at + 1).trim();
    if (domain.length > 0) return domain;
  }
  return trimmed;
}

function generateEnrollmentToken(): { id: string; token: string; preview: string } {
  const token = `enroll_${randomBytes(32).toString('base64url')}`;
  const preview = token.length <= 8 ? token : token.slice(-8);
  return { id: randomUUID(), token, preview };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

@Injectable()
export class SignupProvisioningService {
  constructor(
    private readonly partners: PartnersRepository,
    private readonly partnerUsers: PartnerUsersRepository,
    private readonly typeorm: TypeOrmService,
    private readonly tenants: TenantsRepository,
    private readonly enrollmentTokens: IEnrollmentTokensRepository,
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
      const tenant = await this.tenants.create(
        {
          partnerId,
          name,
          status: 'active',
          config: {},
          createdBy: partnerUserId,
        },
        manager,
      );
      const enrollment = generateEnrollmentToken();
      await this.enrollmentTokens.create(
        {
          id: enrollment.id,
          tenantId: tenant.id,
          partnerId,
          description: 'Initial enrollment token',
          tokenHash: hashToken(enrollment.token),
          tokenPreview: enrollment.preview,
          status: 'active',
          createdBy: partnerUserId,
          updatedBy: partnerUserId,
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

