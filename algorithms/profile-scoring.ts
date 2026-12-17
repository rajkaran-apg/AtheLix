/**
 * Deterministic Attribute Scoring Algorithm (Profile Completeness)
 *
 * Evaluates a set of schema rules in a single O(F) pass over field predicates
 * to compute exact completion percentage and actionable missing labels.
 */

export type FieldScoreRule<T> = {
  label: string;
  weight?: number;
  isComplete: (record: T) => boolean;
};

export type CompletionScoreResult = {
  percent: number;
  completedCount: number;
  totalCount: number;
  missingLabels: string[];
};

/** Evaluates profile completeness dynamically from persisted field rules in O(F) time. */
export function evaluateCompletionScore<T>(
  record: T,
  rules: readonly FieldScoreRule<T>[],
): CompletionScoreResult {
  const missingLabels: string[] = [];
  let completedCount = 0;
  let earnedWeight = 0;
  let totalWeight = 0;

  for (const rule of rules) {
    const w = rule.weight ?? 1;
    totalWeight += w;
    if (rule.isComplete(record)) {
      completedCount += 1;
      earnedWeight += w;
    } else {
      missingLabels.push(rule.label);
    }
  }

  const percent = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;

  return {
    percent,
    completedCount,
    totalCount: rules.length,
    missingLabels,
  };
}
