import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { TokenProxyService } from './token-proxy.service';
import { REQUEST_ID_HEADER } from '../shared/request-id.middleware';
import { EnvService } from '../env/env.service';

@ApiTags('enrollment-tokens')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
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
  @Post('enrollment-tokens')
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: true,
      description: 'Proxied response body from ingestion API.',
    },
  })
  async create(@Req() req: Request, @Res() res: Response, @Body() body: any) {
    const bearer = (req.header('authorization') ?? '').split(' ')[1];
    const requestId = (req as any).requestId ?? req.header(REQUEST_ID_HEADER) ?? undefined;
    const idempotencyHeader = this.env.get('IDEMPOTENCY_KEY_HEADER');
    const idempotencyKey =
      req.header(idempotencyHeader) ??
      req.header('idempotency-key') ??
      req.header('Idempotency-Key') ??
      undefined;

    const tenantIdFromQuery =
      typeof (req.query as any)?.tenant_id === 'string' ? ((req.query as any).tenant_id as string) : undefined;
    const tenantIdFromBody =
      typeof body?.tenant_id === 'string' ? (body.tenant_id as string) : undefined;
    const tenantId = tenantIdFromQuery ?? tenantIdFromBody;

    // Some ingestion deployments require tenant_id in the request body (not just query).
    const effectiveBody =
      body && typeof body === 'object'
        ? { ...(body as Record<string, any>) }
        : ({} as Record<string, any>);
    if (tenantId && typeof effectiveBody.tenant_id !== 'string') {
      effectiveBody.tenant_id = tenantId;
    }

    const proxied = await this.proxy.forward({
      method: 'POST',
      // Some ingestion deployments require tenant_id as a query param even for POST.
      // Forward it when present (from either query string or body).
      path: this.forwardPath(req, '/v1/enrollment-tokens', {
        tenant_id: tenantId,
      }),
      bearerToken: bearer,
      requestId,
      idempotencyKey,
      body: effectiveBody,
    });
    res.status(proxied.status).set(proxied.headers).send(proxied.body);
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

  @Roles('partner_editor')
  @Delete('enrollment-tokens/:token_id')
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: true,
      description: 'Proxied response body from ingestion API.',
    },
  })
  async revoke(@Req() req: Request, @Res() res: Response, @Param('token_id') tokenId: string) {
    const bearer = (req.header('authorization') ?? '').split(' ')[1];
    const requestId = (req as any).requestId ?? req.header(REQUEST_ID_HEADER) ?? undefined;
    const proxied = await this.proxy.forward({
      method: 'DELETE',
      path: this.forwardPath(req, `/v1/enrollment-tokens/${encodeURIComponent(tokenId)}`),
      bearerToken: bearer,
      requestId,
    });
    res.status(proxied.status).set(proxied.headers).send(proxied.body);
  }
}
