export function parsePageSize(input: {
  pageSizeRaw?: string;
  defaultSize?: number;
  maxSize?: number;
}): number {
  const defaultSize = input.defaultSize ?? 50;
  const maxSize = input.maxSize ?? 200;

  const raw = (input.pageSizeRaw ?? '').trim();
  const candidate = raw.length > 0 ? Number(raw) : defaultSize;
  const n = Number.isFinite(candidate) ? candidate : defaultSize;

  return Math.min(Math.max(Math.trunc(n), 1), maxSize);
}
