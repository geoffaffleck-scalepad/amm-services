import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

export type AgentPlatform = 'windows' | 'macos';
export type AgentChannel = 'stable';

export class AgentReleaseQueryDto {
  @ApiPropertyOptional({ enum: ['windows', 'macos'] })
  @IsOptional()
  @IsIn(['windows', 'macos'])
  platform?: AgentPlatform;

  @ApiPropertyOptional({ enum: ['stable'], default: 'stable' })
  @IsOptional()
  @IsIn(['stable'])
  channel?: AgentChannel;
}

export class AgentDownloadQueryDto {
  @ApiProperty({ enum: ['windows', 'macos'] })
  @IsString()
  @IsIn(['windows', 'macos'])
  platform!: AgentPlatform;

  @ApiPropertyOptional({ enum: ['stable'], default: 'stable' })
  @IsOptional()
  @IsIn(['stable'])
  channel?: AgentChannel;
}

