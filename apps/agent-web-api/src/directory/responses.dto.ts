import { ApiProperty } from '@nestjs/swagger';

import { PaginatedResponseDto } from '../shared/envelopes.dto';

export class UserDirectoryItemDto {
  @ApiProperty()
  user_key!: string;

  @ApiProperty({ nullable: true })
  username!: string | null;

  @ApiProperty({ nullable: true })
  department_id!: number | null;

  @ApiProperty({ nullable: true })
  department_name!: string | null;
}

export class UsersListResponseDto extends PaginatedResponseDto {
  @ApiProperty({ type: [UserDirectoryItemDto] })
  items!: UserDirectoryItemDto[];
}

export class BulkDepartmentAssignResponseDto {
  @ApiProperty()
  requested_count!: number;

  @ApiProperty()
  updated_user_count!: number;
}

