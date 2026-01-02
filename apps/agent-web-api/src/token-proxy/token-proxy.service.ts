import { Injectable, ServiceUnavailableException } from '@nestjs/common';

import { EnvService } from '../env/env.service';

type ProxyResponse = {
  status: number;
  body: any;
  headers: Record<string, string>;
};

@Injectable()
export class TokenProxyService {
  constructor(private readonly env: EnvService) {}

  async forward(opts: {
    method: 'GET' | 'POST' | 'DELETE';
    path: string;
    bearerToken: string;
    requestId?: string;
    idempotencyKey?: string;
    body?: any;
  }): Promise<ProxyResponse> {
    const timeoutMs = this.env.get('INGESTION_API_TIMEOUT_MS');
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = new URL(opts.path, this.env.get('INGESTION_API_BASE_URL')).toString();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${opts.bearerToken}`,
        'Content-Type': 'application/json',
      };
      if (opts.requestId) headers['x-request-id'] = opts.requestId;
      if (opts.idempotencyKey) {
        headers[this.env.get('IDEMPOTENCY_KEY_HEADER')] = opts.idempotencyKey;
      }

      const res = await fetch(url, {
        method: opts.method,
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
      });
      const text = await res.text();
      const body = text.length > 0 ? safeJson(text) : null;
      return {
        status: res.status,
        body,
        headers: {
          'content-type': res.headers.get('content-type') ?? 'application/json',
        },
      };
    } catch (e) {
      throw new ServiceUnavailableException('Ingestion API unavailable');
    } finally {
      clearTimeout(t);
    }
  }
}

function safeJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

