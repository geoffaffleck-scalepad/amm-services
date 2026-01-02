import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { PaginatedResponseDto } from '../shared/envelopes.dto';

export class ApplicationCatalogItemDto {
  @ApiProperty()
  application_id!: number;

  @ApiProperty()
  canonical_name!: string;

  @ApiPropertyOptional({ nullable: true })
  type?: string | null;

  @ApiPropertyOptional({ nullable: true })
  vendor?: string | null;

  @ApiPropertyOptional({ nullable: true })
  category?: string | null;

  @ApiPropertyOptional({ type: [String], nullable: true })
  app_keys?: string[] | null;

  @ApiPropertyOptional({ type: [String], nullable: true })
  domain_keys?: string[] | null;
}

export class ApplicationCatalogListResponseDto extends PaginatedResponseDto {
  @ApiProperty({ type: [ApplicationCatalogItemDto] })
  items!: ApplicationCatalogItemDto[];
}

