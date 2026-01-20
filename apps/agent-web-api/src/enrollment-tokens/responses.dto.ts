import { ApiProperty } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class EnrollmentTokenListItemDto {
  @ApiProperty()
  token_id!: string;

  @ApiProperty()
  tenant_id!: string;

  @ApiProperty()
  partner_id!: string;

  @ApiProperty({ nullable: true, type: String })
  site_id!: string | null;

  @ApiProperty()
  description!: string;

  @ApiProperty({ nullable: true, type: String })
  token_preview!: string | null;

  @ApiProperty({ nullable: true, type: Number })
  max_uses!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  remaining_uses!: number | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  expires_at_utc!: string | null;

  @ApiProperty()
  status!: string;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  created_at!: string | null;
}

export class EnrollmentTokensListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [EnrollmentTokenListItemDto] })
  data!: EnrollmentTokenListItemDto[];
}
