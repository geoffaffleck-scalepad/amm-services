import type { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

export const REQUEST_ID_HEADER = 'x-request-id';

export function RequestIdMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.header(REQUEST_ID_HEADER);
    const requestId = header && header.trim().length > 0 ? header : randomUUID();
    (req as any).requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  };
}

