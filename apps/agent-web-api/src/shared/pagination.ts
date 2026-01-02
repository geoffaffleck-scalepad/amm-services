export type CursorPayload = {
  sort_key: unknown;
  id: unknown;
};

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(cursor?: string): CursorPayload | null {
  if (!cursor) return null;
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as CursorPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!('id' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}
