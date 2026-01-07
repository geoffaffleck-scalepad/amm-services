import { ApiProperty } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class InstalledSoftwareDeviceAppDto {
  @ApiProperty()
  tenant_id!: string;

  @ApiProperty()
  device_id!: string;

  @ApiProperty({ nullable: true })
  app_name!: string | null;

  @ApiProperty({ nullable: true })
  app_key!: string | null;

  @ApiProperty({ nullable: true })
  app_version!: string | null;

  @ApiProperty({ nullable: true })
  publisher!: string | null;

  @ApiProperty({ nullable: true })
  source!: string | null;

  @ApiProperty({ nullable: true })
  bundle_id!: string | null;

  @ApiProperty({ nullable: true })
  product_code!: string | null;

  @ApiProperty({ nullable: true, type: [String] })
  user_keys!: string[] | null;

  @ApiProperty({ nullable: true })
  status!: string | null;

  @ApiProperty({ nullable: true })
  devices_installed_count!: number | null;

  @ApiProperty({ nullable: true })
  last_observed_at_utc!: string | null;

  @ApiProperty({ nullable: true })
  first_seen_at_utc!: string | null;

  @ApiProperty({ nullable: true })
  last_seen_at_utc!: string | null;

  @ApiProperty({ nullable: true })
  removed_at_utc!: string | null;

  @ApiProperty({ nullable: true })
  last_ingest_date!: string | null;

  @ApiProperty({ nullable: true })
  last_source_upload_id!: string | null;
}

export class InstalledSoftwareDeviceAppsListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [InstalledSoftwareDeviceAppDto] })
  data!: InstalledSoftwareDeviceAppDto[];
}
