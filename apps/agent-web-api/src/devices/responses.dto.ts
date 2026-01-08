import { ApiProperty } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class DeviceDto {
  @ApiProperty()
  device_id!: string;

  @ApiProperty()
  tenant_id!: string;

  @ApiProperty({ nullable: true, type: String })
  partner_id!: string | null;

  @ApiProperty({ nullable: true, type: String })
  hostname!: string | null;

  @ApiProperty({ nullable: true, type: String })
  client_device_id!: string | null;

  // Back-compat alias (os == os_family)
  @ApiProperty({ nullable: true, type: String })
  os!: string | null;

  @ApiProperty({ nullable: true, type: String })
  os_version!: string | null;

  @ApiProperty({ nullable: true, type: String })
  os_family!: string | null;

  @ApiProperty({ nullable: true, type: String })
  os_build!: string | null;

  @ApiProperty({ nullable: true, type: String })
  architecture!: string | null;

  @ApiProperty({ nullable: true, type: String })
  manufacturer!: string | null;

  @ApiProperty({ nullable: true, type: String })
  model!: string | null;

  @ApiProperty({ nullable: true, type: String })
  cpu_model!: string | null;

  @ApiProperty({ nullable: true, type: Number })
  cpu_logical_cores!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  ram_total_mb!: number | null;

  @ApiProperty({ nullable: true, type: String })
  agent_version!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  installed_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  updated_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date' })
  ingest_date!: string | null;

  @ApiProperty({ nullable: true, type: String })
  source_upload_id!: string | null;

  @ApiProperty({
    nullable: true,
    description: 'Raw details blob from ingestion (shape is not stable).',
    type: 'object',
    additionalProperties: true,
  })
  details!: Record<string, any> | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  last_seen_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String })
  status!: string | null;
}

export class DevicesListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [DeviceDto] })
  data!: DeviceDto[];
}
