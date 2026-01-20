import { Injectable } from '@nestjs/common';

import type { CursorPayload } from './pagination';

@Injectable()
export abstract class IPaginationHelper {
  abstract encodeCursor(payload: CursorPayload): string;
  abstract decodeCursor(cursor?: string): CursorPayload | null;
}
