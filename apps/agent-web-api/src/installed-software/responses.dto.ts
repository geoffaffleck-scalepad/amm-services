import { ApiProperty } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class InstalledSoftwareDeviceAppDto {
  @ApiProperty()
  tenant_id!: string;

  @ApiProperty()
  device_id!: string;

  @ApiProperty({ nullable: true, type: String })
  app_name!: string | null;

  @ApiProperty({ nullable: true, type: String })
  app_key!: string | null;

  @ApiProperty({ nullable: true, type: String })
  app_version!: string | null;

  @ApiProperty({ nullable: true, type: String })
  publisher!: string | null;

  @ApiProperty({ nullable: true, type: String })
  source!: string | null;

  @ApiProperty({ nullable: true, type: String })
  bundle_id!: string | null;

  @ApiProperty({ nullable: true, type: String })
  product_code!: string | null;

  @ApiProperty({ nullable: true, type: [String] })
  user_keys!: string[] | null;

  @ApiProperty({ nullable: true, type: String })
  status!: string | null;

  @ApiProperty({ nullable: true, type: Number })
  devices_installed_count!: number | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  last_observed_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  first_seen_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  last_seen_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  removed_at_utc!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date' })
  last_ingest_date!: string | null;

  @ApiProperty({ nullable: true, type: String })
  last_source_upload_id!: string | null;
}

export class InstalledSoftwareDeviceAppsListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [InstalledSoftwareDeviceAppDto] })
  data!: InstalledSoftwareDeviceAppDto[];
}
