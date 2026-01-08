import { ApiProperty } from '@nestjs/swagger';

export class CursorPaginatedResponseDto {
  @ApiProperty({ description: 'Total number of records matching the query.' })
  total_count!: number;

  @ApiProperty({
    description: 'Opaque cursor for the next page.',
    nullable: true,
    type: String,
  })
  next_cursor!: string | null;
}
