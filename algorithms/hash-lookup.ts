/**
 * Hash Table Indexing & Set Deduplication Utilities
 *
 * Converts O(N) linear array scans and O(N^2) nested lookups into O(N) batch
 * construction followed by O(1) average hash lookups using `Map` and `Set`.
 */

/** Indexes an array of entities by a key selector into a `Map` for O(1) average lookups. */
export function indexByKey<T, K>(items: readonly T[], getKey: (item: T) => K): Map<K, T> {
  const map = new Map<K, T>();
  for (const item of items) {
    map.set(getKey(item), item);
  }
  return map;
}

/** Deduplicates a sequence of primitive/nullable values in O(N) time while preserving order. */
export function uniqueDefined<T>(values: readonly (T | null | undefined)[]): T[] {
  const seen = new Set<T>();
  const result: T[] = [];
  for (const value of values) {
    if (value !== null && value !== undefined && !seen.has(value)) {
      seen.add(value);
      result.push(value);
    }
  }
  return result;
}

/**
 * Collects unique non-empty string labels across multiple lists using a `Set`
 * and returns them sorted alphabetically. Complexity: O(N + U log U).
 */
export function collectSortedUniqueLabels<T>(
  groups: readonly (readonly T[])[],
  getLabel: (item: T) => string | null | undefined,
): string[] {
  const unique = new Set<string>();
  for (const group of groups) {
    for (const item of group) {
      const label = getLabel(item);
      if (label) unique.add(label);
    }
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b));
}
