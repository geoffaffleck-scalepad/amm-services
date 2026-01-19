import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class PartnerDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['active', 'inactive', 'suspended'] })
  status!: string;
}

export class PartnersListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [PartnerDto] })
  data!: PartnerDto[];
}

export class TenantDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  partner_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['active', 'inactive', 'suspended'] })
  status!: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  config?: Record<string, unknown>;
}

export class TenantsListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [TenantDto] })
  data!: TenantDto[];
}

export class DepartmentDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  tenant_id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;
}

export class DepartmentsListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [DepartmentDto] })
  data!: DepartmentDto[];
}
