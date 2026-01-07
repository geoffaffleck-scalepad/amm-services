import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

type ErrorItem = {
  code: string;
  title: string;
  detail: string;
};

function codeForStatus(status: number): string {
  if (status === 400) return 'VALIDATION_ERROR';
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 402) return 'PAYMENT_REQUIRED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 422) return 'UNPROCESSABLE_ENTITY';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 503) return 'SERVICE_UNAVAILABLE';
  if (status >= 500) return 'INTERNAL_ERROR';
  return 'REQUEST_FAILED';
}

function titleForCode(code: string): string {
  switch (code) {
    case 'VALIDATION_ERROR':
      return 'Validation error';
    case 'UNAUTHENTICATED':
      return 'Unauthorized';
    case 'PAYMENT_REQUIRED':
      return 'Payment required';
    case 'FORBIDDEN':
      return 'Forbidden';
    case 'NOT_FOUND':
      return 'Not found';
    case 'CONFLICT':
      return 'Conflict';
    case 'UNPROCESSABLE_ENTITY':
      return 'Unprocessable entity';
    case 'RATE_LIMITED':
      return 'Too many requests';
    case 'SERVICE_UNAVAILABLE':
      return 'Service unavailable';
    case 'INTERNAL_ERROR':
      return 'Internal error';
    default:
      return 'Request failed';
  }
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    const requestId = (req as any).requestId;

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const isHttp = exception instanceof HttpException;
    if (!isHttp || status >= 500) {
      // eslint-disable-next-line no-console
      console.error('Unhandled exception', {
        request_id: requestId,
        path: req.originalUrl,
        method: req.method,
        name: (exception as any)?.name,
        message: (exception as any)?.message,
        code: (exception as any)?.code,
        stack: (exception as any)?.stack,
      });
    }

    const response =
      exception instanceof HttpException ? exception.getResponse() : undefined;

    const detail =
      typeof response === 'string'
        ? { message: response }
        : typeof response === 'object' && response
          ? response
          : undefined;

    const code = codeForStatus(status);

    const messages: string[] = (() => {
      const m = (detail as any)?.message;
      if (Array.isArray(m)) return m.filter((x) => typeof x === 'string');
      if (typeof m === 'string' && m.trim().length > 0) return [m];
      const em = (exception as any)?.message;
      if (typeof em === 'string' && em.trim().length > 0) return [em];
      return [status >= 500 ? 'Internal server error' : 'Request failed'];
    })();

    const errors: ErrorItem[] =
      status === 400 && messages.length > 1
        ? messages.map((msg) => ({
            code,
            title: titleForCode(code),
            detail: msg,
          }))
        : [
            {
              code,
              title: titleForCode(code),
              detail: status >= 500 ? 'Internal server error' : messages[0],
            },
          ];

    res.status(status).json({ errors });
  }
}
