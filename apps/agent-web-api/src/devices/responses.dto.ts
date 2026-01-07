import { ApiProperty } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class DeviceDto {
  @ApiProperty()
  device_id!: string;

  @ApiProperty()
  tenant_id!: string;

  @ApiProperty({ nullable: true })
  partner_id!: string | null;

  @ApiProperty({ nullable: true })
  hostname!: string | null;

  @ApiProperty({ nullable: true })
  client_device_id!: string | null;

  // Back-compat alias (os == os_family)
  @ApiProperty({ nullable: true })
  os!: string | null;

  @ApiProperty({ nullable: true })
  os_version!: string | null;

  @ApiProperty({ nullable: true })
  os_family!: string | null;

  @ApiProperty({ nullable: true })
  os_build!: string | null;

  @ApiProperty({ nullable: true })
  architecture!: string | null;

  @ApiProperty({ nullable: true })
  manufacturer!: string | null;

  @ApiProperty({ nullable: true })
  model!: string | null;

  @ApiProperty({ nullable: true })
  cpu_model!: string | null;

  @ApiProperty({ nullable: true })
  cpu_logical_cores!: number | null;

  @ApiProperty({ nullable: true })
  ram_total_mb!: number | null;

  @ApiProperty({ nullable: true })
  agent_version!: string | null;

  @ApiProperty({ nullable: true })
  installed_at_utc!: string | null;

  @ApiProperty({ nullable: true })
  updated_at_utc!: string | null;

  @ApiProperty({ nullable: true })
  ingest_date!: string | null;

  @ApiProperty({ nullable: true })
  source_upload_id!: string | null;

  @ApiProperty({
    nullable: true,
    description: 'Raw details blob from ingestion (shape is not stable).',
    type: 'object',
    additionalProperties: true,
  })
  details!: Record<string, any> | null;

  @ApiProperty({ nullable: true })
  last_seen_at_utc!: string | null;

  @ApiProperty({ nullable: true })
  status!: string | null;
}

export class DevicesListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [DeviceDto] })
  data!: DeviceDto[];
}
