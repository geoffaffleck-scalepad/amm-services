import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { Roles } from '../auth/roles.decorator';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { TokenProxyService } from './token-proxy.service';
import { REQUEST_ID_HEADER } from '../shared/request-id.middleware';
import { EnvService } from '../env/env.service';

@ApiTags('enrollment-tokens')
@ApiBearerAuth()
@UseGuards(IJwtAuthGuard, IRolesGuard)
@Controller('internal/v1')
export class TokenProxyController {
  constructor(
    private readonly proxy: TokenProxyService,
    private readonly env: EnvService,
  ) {}

  private forwardPath(req: Request, path: string, extra?: Record<string, string | undefined>): string {
    // Prefer Express's raw URL parsing to preserve query params exactly.
    const rawUrl = req.originalUrl ?? req.url ?? '';
    const qIndex = rawUrl.indexOf('?');
    const rawQuery = qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '';

    const params = new URLSearchParams(rawQuery);

    // Also merge known values (helps when the incoming request is built in a way
    // where rawUrl doesn't include what we expect).
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (typeof v === 'string' && v.length > 0 && !params.has(k)) params.set(k, v);
      }
    }

    const query = params.toString();
    return query.length > 0 ? `${path}?${query}` : path;
  }


  @Roles('partner_editor')
  @Get('enrollment-tokens')
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: true,
      description: 'Proxied response body from ingestion API.',
    },
  })
  async list(@Req() req: Request, @Res() res: Response) {
    const bearer = (req.header('authorization') ?? '').split(' ')[1];
    const requestId = (req as any).requestId ?? req.header(REQUEST_ID_HEADER) ?? undefined;
    const proxied = await this.proxy.forward({
      method: 'GET',
      path: this.forwardPath(req, '/v1/enrollment-tokens'),
      bearerToken: bearer,
      requestId,
    });
    res.status(proxied.status).set(proxied.headers).send(proxied.body);
  }


}
