import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

export type AgentPlatform =
  | 'windows'
  | 'macos'
  // Back-compat (macos+arch in a single value)
  | 'macos_arm64'
  | 'macos_x86_64'
  // Common aliases (accepted for compatibility / ergonomics)
  | 'macos-arm64'
  | 'macos-x86_64';
export type AgentChannel = 'stable';
export type AgentMacosArch = 'arm64' | 'x86_64';

export class AgentReleaseQueryDto {
  @ApiPropertyOptional({
    enum: ['windows', 'macos', 'macos_arm64', 'macos_x86_64'],
    description:
      '`macos_arm64`/`macos_x86_64` are supported for compatibility; prefer `platform=macos&arch=...`.',
  })
  @IsOptional()
  @IsIn(['windows', 'macos', 'macos_arm64', 'macos_x86_64', 'macos-arm64', 'macos-x86_64'])
  platform?: AgentPlatform;

  @ApiPropertyOptional({
    enum: ['arm64', 'x86_64'],
    description: 'Required only when `platform=macos` for download redirects; optional for metadata.',
  })
  @IsOptional()
  @IsIn(['arm64', 'x86_64'])
  arch?: AgentMacosArch;

  @ApiPropertyOptional({ enum: ['stable'], default: 'stable' })
  @IsOptional()
  @IsIn(['stable'])
  channel?: AgentChannel;
}

export class AgentDownloadQueryDto {
  @ApiProperty({
    enum: ['windows', 'macos', 'macos_arm64', 'macos_x86_64'],
    description:
      '`macos_arm64`/`macos_x86_64` are supported for compatibility; prefer `platform=macos&arch=...`.',
  })
  @IsString()
  @IsIn(['windows', 'macos', 'macos_arm64', 'macos_x86_64', 'macos-arm64', 'macos-x86_64'])
  platform!: AgentPlatform;

  @ApiPropertyOptional({ enum: ['arm64', 'x86_64'] })
  @IsOptional()
  @IsIn(['arm64', 'x86_64'])
  arch?: AgentMacosArch;

  @ApiPropertyOptional({ enum: ['stable'], default: 'stable' })
  @IsOptional()
  @IsIn(['stable'])
  channel?: AgentChannel;
}
