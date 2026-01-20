import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

import { IPaginationHelper } from './pagination.helper.interface';

export type CursorPayload = {
  sort_key: unknown;
  id: unknown;
};

function cursorKey(): Buffer {
  const secret = process.env.PAGINATION_CURSOR_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error('PAGINATION_CURSOR_SECRET is required (min 16 chars) for opaque cursors');
  }
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function encodeCursor(payload: CursorPayload): string {
  const json = JSON.stringify(payload);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cursorKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, ciphertext, tag]).toString('base64url');
  return `v1.${packed}`;
}

export function decodeCursor(cursor?: string): CursorPayload | null {
  if (!cursor) return null;
  try {
    if (cursor.startsWith('v1.')) {
      const packed = cursor.slice(3);
      const buf = Buffer.from(packed, 'base64url');
      if (buf.length < 12 + 16) return null;
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(buf.length - 16);
      const ciphertext = buf.subarray(12, buf.length - 16);
      const decipher = createDecipheriv('aes-256-gcm', cursorKey(), iv);
      decipher.setAuthTag(tag);
      const json = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      const parsed = JSON.parse(json) as CursorPayload;
      if (!parsed || typeof parsed !== 'object') return null;
      if (!('id' in parsed)) return null;
      return parsed;
    }

    // Legacy (non-opaque) cursor support: base64url(JSON). This will not be emitted
    // by the server anymore, but keeping decode compatibility helps local dev.
    const json = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as CursorPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!('id' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export class PaginationHelper extends IPaginationHelper {
  encodeCursor(payload: CursorPayload): string {
    return encodeCursor(payload);
  }

  decodeCursor(cursor?: string): CursorPayload | null {
    return decodeCursor(cursor);
  }
}
