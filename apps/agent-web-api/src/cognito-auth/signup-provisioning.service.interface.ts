import { Injectable } from '@nestjs/common';

@Injectable()
export abstract class ISignupProvisioningService {
  abstract provisionPartnerForNewUser(opts: {
    cognitoSub: string;
    email: string;
    partnerName?: string | null;
  }): Promise<{ partner_id: string }>;
}
