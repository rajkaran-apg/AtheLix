/**
 * AtheLix Algorithms Index
 *
 * Central module catalog for core Data Structures & Algorithms used across the
 * Next.js application (companion SQL database algorithms such as B-Tree composite
 * indexes, partial indexes, GIN `jsonb_path_ops` indexes, FSM triggers, and
 * `dedupe_key` idempotency live in `supabase/migrations/`).
 */

export * from './cursor-pagination';
export * from './feed-merge-sort';
export * from './hash-lookup';
export * from './profile-scoring';
export * from './search-filter';
export * from './social-graph';
