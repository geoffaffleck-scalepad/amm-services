import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CognitoSignupDto {
  @ApiProperty({
    required: false,
    description:
      'Partner/company name to create during signup. If omitted, a default is derived from the email.',
    example: 'Site Technology',
  })
  @IsOptional()
  @IsString()
  partner_name?: string;

  @ApiProperty({ description: 'Email address (used as Cognito username).', example: 'you@example.com' })
  @IsString()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ description: 'Plaintext password (never logged).', example: 'A-Strong-Password-123!' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class CognitoConfirmSignupDto {
  @ApiProperty({ description: 'Cognito username (email in our setup).', example: 'you@example.com' })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ description: 'Verification code sent by Cognito.' })
  @IsString()
  @IsNotEmpty()
  confirmation_code!: string;
}

export class CognitoLoginDto {
  @ApiProperty({ description: 'Cognito username (email in our setup).', example: 'you@example.com' })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ description: 'Plaintext password (never logged).' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class CognitoRefreshDto {
  @ApiProperty({ description: 'Refresh token from a previous auth response.' })
  @IsString()
  @IsNotEmpty()
  refresh_token!: string;
}

export class CognitoRespondToChallengeDto {
  @ApiProperty({ description: 'ChallengeName from a previous login response.', example: 'NEW_PASSWORD_REQUIRED' })
  @IsString()
  @IsNotEmpty()
  challenge_name!: string;

  @ApiProperty({ description: 'Session from a previous login response.' })
  @IsString()
  @IsNotEmpty()
  session!: string;

  @ApiProperty({ description: 'Cognito username (email in our setup).', example: 'you@example.com' })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ description: 'Required for NEW_PASSWORD_REQUIRED challenges.', required: false })
  @IsOptional()
  @IsString()
  new_password?: string;

  @ApiProperty({ description: 'Required for SMS_MFA or SOFTWARE_TOKEN_MFA challenges.', required: false })
  @IsOptional()
  @IsString()
  mfa_code?: string;
}
