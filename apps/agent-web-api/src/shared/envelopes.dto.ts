import { ApiProperty } from '@nestjs/swagger';

export class PaginatedResponseDto {
  @ApiProperty({ description: 'Opaque cursor for the next page.', nullable: true })
  next_cursor!: string | null;

  @ApiProperty({ description: 'Whether another page exists.' })
  has_more!: boolean;
}

