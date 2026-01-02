import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class UpdateUserDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  department_id!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  username?: string;
}

export class BulkDepartmentAssignDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  department_id!: number;

  @ApiProperty()
  @IsArray()
  @IsString({ each: true })
  user_keys!: string[];
}

