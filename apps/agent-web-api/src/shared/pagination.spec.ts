import { decodeCursor, encodeCursor } from './pagination';

describe('pagination cursor', () => {
  beforeAll(() => {
    process.env.PAGINATION_CURSOR_SECRET = 'test-secret-please-change-me';
  });

  it('round-trips', () => {
    const cursor = encodeCursor({ sort_key: { a: 1 }, id: 'xyz' });
    const decoded = decodeCursor(cursor);
    expect(decoded).not.toBeNull();
    expect(decoded?.id).toBe('xyz');
    expect((decoded?.sort_key as any).a).toBe(1);
  });

  it('returns null for invalid', () => {
    expect(decodeCursor('not-base64')).toBeNull();
  });
});
