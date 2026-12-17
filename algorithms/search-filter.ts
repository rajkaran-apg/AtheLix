/**
 * Multi-Criteria Linear Predicate Search & Filtering
 *
 * Performs O(N * F) normalized case-insensitive substring matching combined
 * with exact attribute predicates across directories, queues, and admin tables.
 */

/** Normalizes a search string once before scanning candidate items. */
export function normalizeSearchQuery(rawQuery: string): string {
  return rawQuery.trim().toLowerCase();
}

/**
 * Returns true if the normalized query matches at least one candidate text field.
 * Short-circuits on the first matching field.
 */
export function matchesAnyField(
  normalizedQuery: string,
  fields: readonly (string | null | undefined)[],
): boolean {
  if (!normalizedQuery) return true;
  for (const field of fields) {
    if (field && field.toLowerCase().includes(normalizedQuery)) {
      return true;
    }
  }
  return false;
}

/**
 * Filters a list in a single O(N) pass using an optional exact predicate and
 * multi-field substring query.
 */
export function filterByQueryAndPredicate<T>(
  items: readonly T[],
  rawQuery: string,
  getSearchFields: (item: T) => readonly (string | null | undefined)[],
  predicate?: (item: T) => boolean,
): T[] {
  const normalized = normalizeSearchQuery(rawQuery);
  return items.filter((item) => {
    if (predicate && !predicate(item)) return false;
    return matchesAnyField(normalized, getSearchFields(item));
  });
}
