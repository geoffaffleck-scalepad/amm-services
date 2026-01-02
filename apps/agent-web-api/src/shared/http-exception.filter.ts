import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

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

    const message =
      (detail as any)?.message && typeof (detail as any).message === 'string'
        ? (detail as any).message
        : status === 500
          ? 'Internal server error'
          : 'Request failed';

    res.status(status).json({
      error:
        status === 400
          ? 'validation_error'
          : status === 401
            ? 'unauthenticated'
            : status === 403
              ? 'unauthorized'
              : status === 404
                ? 'not_found'
                : status === 409
                  ? 'conflict'
                  : status === 503
                    ? 'service_unavailable'
                    : 'internal_error',
      message,
      details: detail,
      request_id: requestId,
      path: req.originalUrl,
    });
  }
}
