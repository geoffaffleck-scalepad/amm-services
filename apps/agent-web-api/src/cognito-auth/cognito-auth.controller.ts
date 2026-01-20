import { Body, Controller, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import {
  CognitoConfirmSignupDto,
  CognitoLoginDto,
  CognitoRefreshDto,
  CognitoRespondToChallengeDto,
  CognitoSignupDto,
} from './dto';
import {
  CognitoAuthResponseDto,
  CognitoOkDto,
  CognitoSignupResponseDto,
} from './responses.dto';
import { ICognitoAuthService } from './cognito-auth.service.interface';
import { ISignupProvisioningService } from './signup-provisioning.service.interface';

function toAuthResponse(payload: any): CognitoAuthResponseDto {
  if (payload?.AuthenticationResult) {
    const ar = payload.AuthenticationResult;
    return {
      type: 'tokens',
      tokens: {
        id_token: ar.IdToken,
        access_token: ar.AccessToken,
        refresh_token: ar.RefreshToken ?? null,
        expires_in: ar.ExpiresIn,
        token_type: ar.TokenType,
      },
      challenge: null,
    };
  }
  if (payload?.ChallengeName && payload?.Session) {
    return {
      type: 'challenge',
      tokens: null,
      challenge: {
        challenge_name: payload.ChallengeName,
        session: payload.Session,
        challenge_parameters: payload.ChallengeParameters ?? null,
      },
    };
  }
  // Unexpected, but keep a stable shape.
  return {
    type: 'challenge',
    tokens: null,
    challenge: {
      challenge_name: 'UNKNOWN',
      session: '',
      challenge_parameters: null,
    },
  };
}

@ApiTags('auth')
@Controller('v1/auth')
export class CognitoAuthController {
  constructor(
    private readonly cognito: ICognitoAuthService,
    private readonly provisioning: ISignupProvisioningService,
  ) {}

  @Post('signup')
  @ApiCreatedResponse({ type: CognitoSignupResponseDto })
  async signup(@Body() body: CognitoSignupDto): Promise<CognitoSignupResponseDto> {
    const resp = await this.cognito.signUp(body.email, body.password);
    const partner = await this.provisioning.provisionPartnerForNewUser({
      cognitoSub: resp.UserSub,
      email: body.email,
      partnerName: body.partner_name ?? null,
    });
    return {
      user_sub: resp.UserSub,
      partner_id: partner.partner_id,
      user_confirmed: !!resp.UserConfirmed,
      code_delivery_details: resp.CodeDeliveryDetails ?? null,
    };
  }

  @Post('confirm-signup')
  @ApiOkResponse({ type: CognitoOkDto })
  async confirmSignup(@Body() body: CognitoConfirmSignupDto): Promise<CognitoOkDto> {
    await this.cognito.confirmSignUp(body.username, body.confirmation_code);
    return { ok: true };
  }

  @Post('login')
  @ApiOkResponse({ type: CognitoAuthResponseDto })
  async login(@Body() body: CognitoLoginDto): Promise<CognitoAuthResponseDto> {
    const resp = await this.cognito.initiateAuth(body.username, body.password);
    return toAuthResponse(resp);
  }

  @Post('respond')
  @ApiOkResponse({ type: CognitoAuthResponseDto })
  async respondToChallenge(
    @Body() body: CognitoRespondToChallengeDto,
  ): Promise<CognitoAuthResponseDto> {
    const resp = await this.cognito.respondToAuthChallenge({
      challengeName: body.challenge_name,
      session: body.session,
      username: body.username,
      newPassword: body.new_password,
      mfaCode: body.mfa_code,
    });
    return toAuthResponse(resp);
  }

  @Post('refresh')
  @ApiOkResponse({ type: CognitoAuthResponseDto })
  async refresh(@Body() body: CognitoRefreshDto): Promise<CognitoAuthResponseDto> {
    const resp = await this.cognito.refresh(body.refresh_token);
    return toAuthResponse(resp);
  }
}
