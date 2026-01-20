import { BadRequestException, Injectable } from '@nestjs/common';

import { IEnvService } from '../env/env.service.interface';
import { ICognitoAuthService } from './cognito-auth.service.interface';

type CognitoErrorBody = {
  __type?: string;
  message?: string;
  Message?: string;
};

function inferRegionFromIssuer(issuer: string): string | null {
  try {
    const url = new URL(issuer);
    // issuer host looks like: cognito-idp.us-east-2.amazonaws.com
    const parts = url.hostname.split('.');
    const idx = parts.indexOf('cognito-idp');
    const region = idx >= 0 && parts[idx + 1] ? parts[idx + 1] : null;
    return region;
  } catch {
    return null;
  }
}

@Injectable()
export class CognitoAuthService extends ICognitoAuthService {
  private readonly endpoint: string;
  private readonly clientId: string;

  constructor(env: IEnvService) {
    super();
    const endpointOverride = env.get('COGNITO_ENDPOINT');
    if (endpointOverride && endpointOverride.trim().length > 0) {
      this.endpoint = endpointOverride.endsWith('/') ? endpointOverride : `${endpointOverride}/`;
    } else {
      const issuer = env.get('COGNITO_ISSUER');
      const region =
        inferRegionFromIssuer(issuer) ?? process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION;
      if (!region) throw new Error('Unable to infer AWS region for Cognito auth');
      this.endpoint = `https://cognito-idp.${region}.amazonaws.com/`;
    }
    this.clientId = env.get('COGNITO_AUDIENCE');
  }

  private async call<T>(action: string, body: unknown): Promise<T> {
    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': `AWSCognitoIdentityProviderService.${action}`,
      },
      body: JSON.stringify(body),
    });

    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as any) : {};

    if (!res.ok) {
      const err = parsed as CognitoErrorBody;
      const message = err.message ?? err.Message ?? 'Cognito request failed';
      const code = err.__type ? String(err.__type).split('#').pop() : undefined;
      throw new BadRequestException(message, { cause: { code, status: res.status } as any });
    }

    return parsed as T;
  }

  async signUp(email: string, password: string) {
    return this.call<any>('SignUp', {
      ClientId: this.clientId,
      Username: email,
      Password: password,
      UserAttributes: [{ Name: 'email', Value: email }],
    });
  }

  async confirmSignUp(username: string, confirmationCode: string) {
    return this.call<any>('ConfirmSignUp', {
      ClientId: this.clientId,
      Username: username,
      ConfirmationCode: confirmationCode,
    });
  }

  async initiateAuth(username: string, password: string) {
    return this.call<any>('InitiateAuth', {
      AuthFlow: 'USER_PASSWORD_AUTH',
      ClientId: this.clientId,
      AuthParameters: {
        USERNAME: username,
        PASSWORD: password,
      },
    });
  }

  async refresh(refreshToken: string) {
    return this.call<any>('InitiateAuth', {
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      ClientId: this.clientId,
      AuthParameters: {
        REFRESH_TOKEN: refreshToken,
      },
    });
  }

  async respondToAuthChallenge(opts: {
    challengeName: string;
    session: string;
    username: string;
    newPassword?: string;
    mfaCode?: string;
  }) {
    const responses: Record<string, string> = { USERNAME: opts.username };

    if (opts.challengeName === 'NEW_PASSWORD_REQUIRED') {
      if (!opts.newPassword) throw new BadRequestException('new_password is required for NEW_PASSWORD_REQUIRED');
      responses.NEW_PASSWORD = opts.newPassword;
    }
    if (opts.challengeName === 'SMS_MFA') {
      if (!opts.mfaCode) throw new BadRequestException('mfa_code is required for SMS_MFA');
      responses.SMS_MFA_CODE = opts.mfaCode;
    }
    if (opts.challengeName === 'SOFTWARE_TOKEN_MFA') {
      if (!opts.mfaCode) throw new BadRequestException('mfa_code is required for SOFTWARE_TOKEN_MFA');
      responses.SOFTWARE_TOKEN_MFA_CODE = opts.mfaCode;
    }

    return this.call<any>('RespondToAuthChallenge', {
      ClientId: this.clientId,
      ChallengeName: opts.challengeName,
      Session: opts.session,
      ChallengeResponses: responses,
    });
  }
}

