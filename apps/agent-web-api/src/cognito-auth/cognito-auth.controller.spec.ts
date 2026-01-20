import { Test } from '@nestjs/testing';

import { CognitoAuthController } from './cognito-auth.controller';
import { ICognitoAuthService } from './cognito-auth.service.interface';
import { ISignupProvisioningService } from './signup-provisioning.service.interface';

describe('CognitoAuthController', () => {
  const makeCognito = () => ({
    signUp: jest.fn(),
    confirmSignUp: jest.fn(),
    initiateAuth: jest.fn(),
    respondToAuthChallenge: jest.fn(),
    refresh: jest.fn(),
  });

  const makeProvisioning = () => ({
    provisionPartnerForNewUser: jest.fn(),
  });

  const createController = async () => {
    const cognito = makeCognito();
    const provisioning = makeProvisioning();
    const moduleRef = await Test.createTestingModule({
      controllers: [CognitoAuthController],
      providers: [
        { provide: ICognitoAuthService, useValue: cognito },
        { provide: ISignupProvisioningService, useValue: provisioning },
      ],
    }).compile();
    return { controller: moduleRef.get(CognitoAuthController), cognito, provisioning };
  };

  it('signs up and provisions partner', async () => {
    const { controller, cognito, provisioning } = await createController();
    cognito.signUp.mockResolvedValue({
      UserSub: 'cognito-sub',
      UserConfirmed: false,
      CodeDeliveryDetails: { Destination: 'user@example.com' },
    });
    provisioning.provisionPartnerForNewUser.mockResolvedValue({ partner_id: 'partner-1' });

    const res = await controller.signup({
      email: 'user@example.com',
      password: 'A-Strong-Password-123!',
      partner_name: 'Acme Co',
    });

    expect(cognito.signUp).toHaveBeenCalledWith('user@example.com', 'A-Strong-Password-123!');
    expect(provisioning.provisionPartnerForNewUser).toHaveBeenCalledWith({
      cognitoSub: 'cognito-sub',
      email: 'user@example.com',
      partnerName: 'Acme Co',
    });
    expect(res).toEqual({
      user_sub: 'cognito-sub',
      partner_id: 'partner-1',
      user_confirmed: false,
      code_delivery_details: { Destination: 'user@example.com' },
    });
  });

  it('confirms signup', async () => {
    const { controller, cognito } = await createController();
    cognito.confirmSignUp.mockResolvedValue(undefined);

    const res = await controller.confirmSignup({
      username: 'user@example.com',
      confirmation_code: '123456',
    });

    expect(cognito.confirmSignUp).toHaveBeenCalledWith('user@example.com', '123456');
    expect(res).toEqual({ ok: true });
  });

  it('returns tokens for login', async () => {
    const { controller, cognito } = await createController();
    cognito.initiateAuth.mockResolvedValue({
      AuthenticationResult: {
        IdToken: 'id-token',
        AccessToken: 'access-token',
        RefreshToken: 'refresh-token',
        ExpiresIn: 3600,
        TokenType: 'Bearer',
      },
    });

    const res = await controller.login({
      username: 'user@example.com',
      password: 'A-Strong-Password-123!',
    });

    expect(cognito.initiateAuth).toHaveBeenCalledWith('user@example.com', 'A-Strong-Password-123!');
    expect(res).toEqual({
      type: 'tokens',
      tokens: {
        id_token: 'id-token',
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expires_in: 3600,
        token_type: 'Bearer',
      },
      challenge: null,
    });
  });

  it('returns challenge for respond', async () => {
    const { controller, cognito } = await createController();
    cognito.respondToAuthChallenge.mockResolvedValue({
      ChallengeName: 'NEW_PASSWORD_REQUIRED',
      Session: 'session-1',
      ChallengeParameters: { USER_ID_FOR_SRP: 'abc' },
    });

    const res = await controller.respondToChallenge({
      challenge_name: 'NEW_PASSWORD_REQUIRED',
      session: 'session-1',
      username: 'user@example.com',
      new_password: 'New-Password-123!',
      mfa_code: undefined,
    });

    expect(cognito.respondToAuthChallenge).toHaveBeenCalledWith({
      challengeName: 'NEW_PASSWORD_REQUIRED',
      session: 'session-1',
      username: 'user@example.com',
      newPassword: 'New-Password-123!',
      mfaCode: undefined,
    });
    expect(res).toEqual({
      type: 'challenge',
      tokens: null,
      challenge: {
        challenge_name: 'NEW_PASSWORD_REQUIRED',
        session: 'session-1',
        challenge_parameters: { USER_ID_FOR_SRP: 'abc' },
      },
    });
  });

  it('refreshes tokens', async () => {
    const { controller, cognito } = await createController();
    cognito.refresh.mockResolvedValue({
      AuthenticationResult: {
        IdToken: 'id-token',
        AccessToken: 'access-token',
        RefreshToken: undefined,
        ExpiresIn: 3600,
        TokenType: 'Bearer',
      },
    });

    const res = await controller.refresh({ refresh_token: 'refresh-token' });

    expect(cognito.refresh).toHaveBeenCalledWith('refresh-token');
    expect(res).toEqual({
      type: 'tokens',
      tokens: {
        id_token: 'id-token',
        access_token: 'access-token',
        refresh_token: null,
        expires_in: 3600,
        token_type: 'Bearer',
      },
      challenge: null,
    });
  });
});
