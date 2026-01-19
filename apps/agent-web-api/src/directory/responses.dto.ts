import { ApiProperty } from '@nestjs/swagger';

import { CursorPaginatedResponseDto } from '../shared/envelopes.dto';

export class UserDirectoryItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ nullable: true, type: String })
  username!: string | null;

  @ApiProperty({ nullable: true, type: String })
  department_id!: string | null;

  @ApiProperty({ nullable: true, type: String })
  department_name!: string | null;
}

export class UsersListResponseDto extends CursorPaginatedResponseDto {
  @ApiProperty({ type: [UserDirectoryItemDto] })
  data!: UserDirectoryItemDto[];
}

export class BulkDepartmentAssignResponseDto {
  @ApiProperty()
  requested_count!: number;

  @ApiProperty()
  updated_user_count!: number;
}
