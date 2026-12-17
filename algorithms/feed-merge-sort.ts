/**
 * Multi-Stream Chronological Merge & Sorting Algorithm
 *
 * Combines heterogeneous feed streams (organization posts, events, consented player
 * announcements, and member posts) using a deterministic `(time DESC, id DESC)` comparator.
 * Complexity: O(K log K) where K is the bounded candidate window across streams.
 */

export type TimedFeedRecord = {
  id: string;
  time: string;
};

/**
 * Compares two activity records in descending chronological order (`time DESC, id DESC`)
 * so concurrent timestamps maintain a deterministic tie-break.
 */
export function compareFeedTimelineDesc(a: TimedFeedRecord, b: TimedFeedRecord): number {
  const timeDiff = Date.parse(b.time) - Date.parse(a.time);
  if (timeDiff !== 0) return timeDiff;
  return b.id.localeCompare(a.id);
}

/**
 * Merges multiple pre-filtered feed streams into one unified reverse-chronological timeline.
 * Time: O(K log K), Space: O(K).
 */
export function mergeChronologicalStreams<T extends TimedFeedRecord>(
  streams: readonly (readonly T[])[],
): T[] {
  const merged: T[] = [];
  for (const stream of streams) {
    for (const item of stream) {
      merged.push(item);
    }
  }
  return merged.sort(compareFeedTimelineDesc);
}
