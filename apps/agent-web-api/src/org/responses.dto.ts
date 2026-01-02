import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { PaginatedResponseDto } from '../shared/envelopes.dto';

export class PartnerDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['active', 'inactive', 'suspended'] })
  status!: string;
}

export class PartnersListResponseDto extends PaginatedResponseDto {
  @ApiProperty({ type: [PartnerDto] })
  items!: PartnerDto[];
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

export class TenantsListResponseDto extends PaginatedResponseDto {
  @ApiProperty({ type: [TenantDto] })
  items!: TenantDto[];
}

export class DepartmentDto {
  @ApiProperty()
  id!: number;

  @ApiProperty()
  tenant_id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;

  @ApiProperty({ enum: ['active', 'inactive'] })
  status!: string;
}

export class DepartmentsListResponseDto extends PaginatedResponseDto {
  @ApiProperty({ type: [DepartmentDto] })
  items!: DepartmentDto[];
}

