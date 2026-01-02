import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export class ReportQueryDto {
  @ApiProperty({ example: '2025-01-01' })
  @IsString()
  @Matches(dateRegex)
  date_from!: string;

  @ApiProperty({ example: '2025-01-31' })
  @IsString()
  @Matches(dateRegex)
  date_to!: string;

  @IsOptional()
  @IsString()
  department_id?: string;

  @IsOptional()
  @IsIn(['day', 'department', 'day,department'])
  group_by?: 'day' | 'department' | 'day,department';

  @IsOptional()
  @IsIn(['total_active_ms', 'total_session_count'])
  sort_by?: 'total_active_ms' | 'total_session_count';
}

