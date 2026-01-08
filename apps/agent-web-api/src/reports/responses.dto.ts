import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class AppActivityReportRowDto {
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date', description: 'Present when grouped by day.' })
  activity_date?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  department_id?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  department_name?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  application_id?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  canonical_name?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  app_key?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  app_name?: string | null;

  @ApiProperty({ nullable: true, type: Number })
  total_active_ms!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  total_session_count!: number | null;

  @ApiProperty({ nullable: true, type: Number, description: 'Only populated for department-scoped queries.' })
  contributor_count!: number | null;

  @ApiProperty()
  suppressed!: boolean;
}

export class WebActivityReportRowDto {
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  activity_date?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  department_id?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  department_name?: string | null;

  @ApiProperty()
  domain!: string;

  @ApiPropertyOptional({ nullable: true, type: Number })
  application_id?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  canonical_name?: string | null;

  @ApiProperty({ nullable: true, type: Number })
  total_active_ms!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  total_session_count!: number | null;

  @ApiProperty({ nullable: true, type: Number, description: 'Only populated for department-scoped queries.' })
  contributor_count!: number | null;

  @ApiProperty()
  suppressed!: boolean;
}

export class DepartmentUsageReportRowDto {
  @ApiProperty()
  department_id!: number;

  @ApiPropertyOptional({ nullable: true, type: String })
  department_name?: string | null;

  @ApiProperty({ nullable: true, type: Number })
  total_active_ms!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  total_session_count!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  contributor_count!: number | null;

  @ApiProperty()
  suppressed!: boolean;
}

export class UnmappedDomainDto {
  @ApiProperty()
  domain!: string;

  @ApiProperty()
  total_active_ms!: number;
}

export class AppActivityReportResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [AppActivityReportRowDto] })
  data!: AppActivityReportRowDto[];
}

export class WebActivityReportResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [WebActivityReportRowDto] })
  data!: WebActivityReportRowDto[];
}

export class DepartmentUsageReportResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [DepartmentUsageReportRowDto] })
  data!: DepartmentUsageReportRowDto[];
}

export class UnmappedDomainsResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [UnmappedDomainDto] })
  data!: UnmappedDomainDto[];
}
