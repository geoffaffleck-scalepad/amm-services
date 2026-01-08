import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class AgentPlatformArtifactDto {
  @ApiProperty({ example: 'ScalepadAgent-1.8.3.msi' })
  filename!: string;

  @ApiProperty({ example: 'application/octet-stream' })
  content_type!: string;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 12345678 })
  size_bytes!: number | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'abcdef...' })
  sha256!: string | null;

  @ApiProperty({ description: 'Download URL (may later become a signed URL).' })
  download_url!: string;
}

export class AgentMacosPlatformsDto {
  @ApiPropertyOptional({ type: AgentPlatformArtifactDto, nullable: true })
  arm64!: AgentPlatformArtifactDto | null;

  @ApiPropertyOptional({ type: AgentPlatformArtifactDto, nullable: true })
  x86_64!: AgentPlatformArtifactDto | null;
}

export class AgentPlatformsDto {
  @ApiPropertyOptional({ type: AgentPlatformArtifactDto, nullable: true })
  windows!: AgentPlatformArtifactDto | null;

  @ApiProperty({ type: AgentMacosPlatformsDto })
  macos!: AgentMacosPlatformsDto;
}

export class AgentReleaseDto {
  @ApiProperty({ enum: ['stable'] })
  channel!: 'stable';

  @ApiProperty({ example: '1.8.3' })
  version!: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date-time',
    example: '2025-12-30T01:23:45Z',
    description: 'ISO-8601 timestamp (UTC) when published.',
  })
  published_at!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'https://github.com/Scalepad/scalepad-agent/releases/tag/v1.8.3',
  })
  notes_url!: string | null;

  @ApiProperty({ type: AgentPlatformsDto })
  platforms!: AgentPlatformsDto;
}

export class AgentReleasesListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [AgentReleaseDto] })
  data!: AgentReleaseDto[];
}

export class AgentDownloadLinksStableDto {
  @ApiProperty({ example: '0.0.1' })
  version!: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'https://cdn.example.com/agent/windows/0.0.1/ScalepadAgent-0.0.1.msi',
  })
  windows!: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 462848 })
  windows_size_bytes!: number | null;

  @ApiProperty({
    example: {
      arm64: 'https://cdn.example.com/agent/macos/arm64/0.0.1/ScalepadAgent-0.0.1.pkg',
      arm64_size_bytes: 8065307,
      x86_64: 'https://cdn.example.com/agent/macos/x86_64/0.0.1/ScalepadAgent-0.0.1.pkg',
      x86_64_size_bytes: 8065307,
    },
  })
  macos!: {
    arm64: string | null;
    arm64_size_bytes: number | null;
    x86_64: string | null;
    x86_64_size_bytes: number | null;
  };
}

export class AgentDownloadLinksLatestDto {
  @ApiProperty({ example: 'https://cdn.example.com/agent/windows/latest/ScalepadAgent.msi' })
  windows!: string;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 462848 })
  windows_size_bytes!: number | null;

  @ApiProperty({
    example: {
      arm64: 'https://cdn.example.com/agent/macos/arm64/latest/ScalepadAgent.pkg',
      arm64_size_bytes: 8065307,
      x86_64: 'https://cdn.example.com/agent/macos/x86_64/latest/ScalepadAgent.pkg',
      x86_64_size_bytes: 8065307,
    },
  })
  macos!: {
    arm64: string;
    arm64_size_bytes: number | null;
    x86_64: string;
    x86_64_size_bytes: number | null;
  };
}

export class AgentDownloadLinksResponseDto {
  @ApiProperty({ type: AgentDownloadLinksStableDto })
  stable!: AgentDownloadLinksStableDto;

  @ApiProperty({ type: AgentDownloadLinksLatestDto })
  latest!: AgentDownloadLinksLatestDto;
}
