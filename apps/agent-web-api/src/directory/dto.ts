import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateUserDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  department_id!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  username?: string;
}

export class BulkDepartmentAssignDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  department_id!: string;

  @ApiProperty()
  @IsArray()
  @IsString({ each: true })
  user_ids!: string[];
}

