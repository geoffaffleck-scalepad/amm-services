import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';

import { IPartnersRepository } from '../org/partners.repository.interface';
import { IPartnerUsersRepository } from '../auth/partner-users.repository.interface';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import { ITenantsRepository } from '../org/tenants.repository.interface';
import { IEnrollmentTokensRepository } from '../enrollment-tokens/enrollment-tokens.repository.interface';
import { ISignupProvisioningService } from './signup-provisioning.service.interface';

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
export class SignupProvisioningService extends ISignupProvisioningService {
  constructor(
    private readonly partners: IPartnersRepository,
    private readonly partnerUsers: IPartnerUsersRepository,
    private readonly typeorm: ITypeOrmService,
    private readonly tenants: ITenantsRepository,
    private readonly enrollmentTokens: IEnrollmentTokensRepository,
  ) {
    super();
  }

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
      try {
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
      } catch (error) {
        console.error('Error provisioning partner for new user', error);
        throw error;
      }
    });
    return { partner_id: partnerId };
  }

  // Creation now handled via PartnersRepository.
}

