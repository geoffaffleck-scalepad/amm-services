import { ApiProperty } from '@nestjs/swagger';

export class CognitoTokensDto {
  @ApiProperty()
  id_token!: string;

  @ApiProperty()
  access_token!: string;

  @ApiProperty({ required: false, nullable: true, type: String })
  refresh_token!: string | null;

  @ApiProperty()
  expires_in!: number;

  @ApiProperty()
  token_type!: string;
}

export class CognitoChallengeDto {
  @ApiProperty()
  challenge_name!: string;

  @ApiProperty()
  session!: string;

  @ApiProperty({ required: false, nullable: true, type: Object })
  challenge_parameters!: Record<string, string> | null;
}

export class CognitoAuthResponseDto {
  @ApiProperty({ enum: ['tokens', 'challenge'] })
  type!: 'tokens' | 'challenge';

  @ApiProperty({ required: false, nullable: true, type: CognitoTokensDto })
  tokens!: CognitoTokensDto | null;

  @ApiProperty({ required: false, nullable: true, type: CognitoChallengeDto })
  challenge!: CognitoChallengeDto | null;
}

export class CognitoSignupResponseDto {
  @ApiProperty({ description: 'Cognito user sub (UUID-like).' })
  user_sub!: string;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    description: 'Partner ID created for this user at signup (when enabled).',
  })
  partner_id!: string | null;

  @ApiProperty()
  user_confirmed!: boolean;

  @ApiProperty({ required: false, nullable: true, type: Object })
  code_delivery_details!: Record<string, any> | null;
}

export class CognitoOkDto {
  @ApiProperty()
  ok!: boolean;
}
