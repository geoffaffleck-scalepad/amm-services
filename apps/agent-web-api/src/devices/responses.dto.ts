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
  unique_key!: string | null;

  @ApiProperty({ nullable: true, type: String })
  name!: string | null;

  @ApiProperty({ nullable: true, type: String })
  status!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  installed_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  last_seen_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String })
  os_name!: string | null;

  @ApiProperty({ nullable: true, type: String })
  os_version!: string | null;

  @ApiProperty({ nullable: true, type: String })
  manufacturer!: string | null;

  @ApiProperty({ nullable: true, type: String })
  model!: string | null;

  @ApiProperty({ nullable: true, type: Number })
  ram!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  cpu_cores!: number | null;

  @ApiProperty({ nullable: true, type: String })
  cpu_model!: string | null;

  @ApiProperty({ nullable: true, type: String })
  chrome_version!: string | null;

  @ApiProperty({ nullable: true, type: String })
  edge_version!: string | null;

  @ApiProperty({ nullable: true, type: String })
  firefox_version!: string | null;

  @ApiProperty({ nullable: true, type: String })
  agent_version!: string | null;
}

export class DevicesListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [DeviceDto] })
  data!: DeviceDto[];
}
