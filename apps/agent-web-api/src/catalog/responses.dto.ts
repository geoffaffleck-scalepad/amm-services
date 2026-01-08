import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class ApplicationCatalogItemDto {
  @ApiProperty()
  application_id!: number;

  @ApiProperty()
  canonical_name!: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  type?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  vendor?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  category?: string | null;

  @ApiPropertyOptional({ type: [String], nullable: true })
  app_keys?: string[] | null;

  @ApiPropertyOptional({ type: [String], nullable: true })
  domain_keys?: string[] | null;
}

export class ApplicationCatalogListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [ApplicationCatalogItemDto] })
  data!: ApplicationCatalogItemDto[];
}
