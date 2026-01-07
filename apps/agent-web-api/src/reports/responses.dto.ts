import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class AppActivityReportRowDto {
  @ApiPropertyOptional({ nullable: true, description: 'Present when grouped by day.' })
  activity_date?: string | null;

  @ApiPropertyOptional({ nullable: true })
  department_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  department_name?: string | null;

  @ApiPropertyOptional({ nullable: true })
  application_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  canonical_name?: string | null;

  @ApiPropertyOptional({ nullable: true })
  app_key?: string | null;

  @ApiPropertyOptional({ nullable: true })
  app_name?: string | null;

  @ApiProperty({ nullable: true })
  total_active_ms!: number | null;

  @ApiProperty({ nullable: true })
  total_session_count!: number | null;

  @ApiProperty({ nullable: true, description: 'Only populated for department-scoped queries.' })
  contributor_count!: number | null;

  @ApiProperty()
  suppressed!: boolean;
}

export class WebActivityReportRowDto {
  @ApiPropertyOptional({ nullable: true })
  activity_date?: string | null;

  @ApiPropertyOptional({ nullable: true })
  department_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  department_name?: string | null;

  @ApiProperty()
  domain!: string;

  @ApiPropertyOptional({ nullable: true })
  application_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  canonical_name?: string | null;

  @ApiProperty({ nullable: true })
  total_active_ms!: number | null;

  @ApiProperty({ nullable: true })
  total_session_count!: number | null;

  @ApiProperty({ nullable: true, description: 'Only populated for department-scoped queries.' })
  contributor_count!: number | null;

  @ApiProperty()
  suppressed!: boolean;
}

export class DepartmentUsageReportRowDto {
  @ApiProperty()
  department_id!: number;

  @ApiPropertyOptional({ nullable: true })
  department_name?: string | null;

  @ApiProperty({ nullable: true })
  total_active_ms!: number | null;

  @ApiProperty({ nullable: true })
  total_session_count!: number | null;

  @ApiProperty({ nullable: true })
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
