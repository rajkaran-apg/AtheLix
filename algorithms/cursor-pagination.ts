/**
 * Keyset (Cursor-Based) Pagination Algorithm
 *
 * Replaces O(N + K) OFFSET scanning with O(log N + K) composite B-Tree seeks
 * over `(timestamp, id)` pairs encoded as Base64URL opaque cursors.
 */

export type FeedCursor = {
  at: string;
  id: string;
};

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

/** Encodes a `(timestamp, uuid)` boundary key into an opaque Base64URL cursor in O(1) time. */
export function encodeCursor(at: string, id: string): string {
  return Buffer.from(JSON.stringify({ at, id })).toString('base64url');
}

/** Validates and decodes an incoming Base64URL keyset cursor in O(1) time. */
export function parseCursor(value: string | null): FeedCursor | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const { at, id } = parsed as Record<string, unknown>;
    if (
      typeof at !== 'string' ||
      !Number.isFinite(Date.parse(at)) ||
      typeof id !== 'string' ||
      !UUID_PATTERN.test(id)
    ) {
      return null;
    }
    return { at: new Date(at).toISOString(), id };
  } catch {
    return null;
  }
}

/**
 * Slices an over-fetched (`limit + 1`) sequence into the current page and derives
 * the next cursor only when additional items remain, in O(K) time.
 */
export function sliceCursorPage<T>(
  items: readonly T[],
  limit: number,
  getKey: (item: T) => FeedCursor,
): { page: T[]; nextCursor: string | null } {
  const page = items.slice(0, limit);
  const last = page.at(-1);
  const nextCursor =
    items.length > limit && last
      ? (() => {
          const key = getKey(last);
          return encodeCursor(key.at, key.id);
        })()
      : null;
  return { page, nextCursor };
}
