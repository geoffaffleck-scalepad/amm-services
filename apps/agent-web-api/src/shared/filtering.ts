import { BadRequestException } from '@nestjs/common';

export type FilterOp = 'eq' | 'cont' | 'gt' | 'gte' | 'lt' | 'lte' | 'in';

export type ParsedFilter =
  | { op: Exclude<FilterOp, 'in'>; value: string }
  | { op: 'in'; values: string[] };

export function parseFilter(input: unknown): ParsedFilter {
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw new BadRequestException('Invalid filter value');
  }
  const raw = input.trim();

  const idx = raw.indexOf(':');
  const hasOp = idx > 0;
  const opRaw = hasOp ? raw.slice(0, idx) : 'eq';
  const rest = hasOp ? raw.slice(idx + 1) : raw;

  const op = opRaw as FilterOp;
  if (!['eq', 'cont', 'gt', 'gte', 'lt', 'lte', 'in'].includes(op)) {
    throw new BadRequestException('Unsupported filter operator');
  }

  if (op === 'in') {
    const values = rest
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (values.length === 0) throw new BadRequestException('Invalid filter value');
    return { op: 'in', values };
  }

  if (rest.trim().length === 0) throw new BadRequestException('Invalid filter value');
  return { op: op as Exclude<FilterOp, 'in'>, value: rest.trim() };
}

