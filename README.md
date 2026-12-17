# AtheLix

AtheLix is a sports and esports community network for RGPV CY-502 Design and Analysis of Algorithms. Members create a profile, follow organizations, and receive a chronological feed of their published posts and event updates.

## Current build

- Supabase Auth sign-up, email confirmation, sign-in, and sign-out
- Required member profile onboarding
- Organization discovery and follow/unfollow
- Organization listing requests, moderator review, and verified organization ownership
- Organization workspace for publishing member posts and events
- Consent-controlled player announcements with instant revocation
- Feed assembled from followed organizations' published posts and upcoming events
- In-app notifications generated for followed organizations' event announcements and important changes
- Versioned `/api/v1` endpoints for organizations, mixed activity feed, notifications, and follow actions
- PostgreSQL indexes, row-level security, and event notification deduplication
- Responsive web layouts; server-side data and session handling leave room for a future mobile client

## CY-502 concepts in the product

- A member-to-organization follow graph powers feed membership and roster/event fan-out.
- Posts, events, and roster updates are merged into one newest-first timeline; indexed timestamps and stable keyset cursors support larger feeds without loading an entire history.
- Event publication creates one idempotent notification per follower and event revision.
- Database checks protect event time ranges and player-consent rules before records become public.

Tournament roster matching and conflict-free schedule generation are planned as the next algorithm-heavy product area; they will be implemented as real organizer workflows rather than a standalone algorithm showcase.

The application intentionally displays real database records only. Unclaimed starter directory listings (sports bodies, clubs, leagues, teams, esports organizers, and public athlete listings) are explicitly labeled `unclaimed`, cite their official public source URL and last-verified timestamp, and never fabricate Auth users, posts, events, follower counts, or connections. External telemetry/log streams are not fabricated in-app; Platform Admins are linked to the Supabase Dashboard for live logs and backups.

## Local setup

1. Install Node.js 20.9 or newer.
2. Copy `.env.example` to `.env.local` and add a Supabase project URL, publishable key, and the site URL. The ZIP intentionally omits `.env.local` because it can contain project credentials.
3. Apply all migrations in order in your Supabase SQL editor or CLI:
   - `supabase/migrations/202612080001_initial_schema.sql`
   - `supabase/migrations/202612080002_directory_networking_admin.sql`
   - `supabase/migrations/202612080003_main_admin_hierarchy.sql`
   - `supabase/migrations/202612080004_fast_queries_and_indexes.sql`
   - `supabase/migrations/202612080005_grants_security_and_rls_tuning.sql`
4. In Supabase Auth settings, enable email confirmation, enable TOTP Multi-Factor Authentication (MFA), and allow the local callback URL `http://localhost:3000/auth/callback`.
5. After creating and onboarding your own account, promote **only yourself** as the sole `main_admin` in the Supabase SQL editor:
   `insert into public.platform_admins (user_id, role) select id, 'main_admin' from auth.users where email = 'your-main-admin-email@example.com';`
   PostgreSQL enforces a single `main_admin` row (`one_main_admin_only`). From `/admin` -> **Admin Access**, only the Main Administrator can choose to appoint or revoke delegated `moderator` accounts.
6. Optional for production/staging: once your Platform Admins have enrolled TOTP MFA on `/settings`, set `ADMIN_REQUIRE_MFA=true` in your hosting environment so `/admin` mutations and claim reviews require an `AAL2` verified session.
7. Run `npm install`, then `npm run dev`.

Without Supabase configuration, AtheLix shows setup instructions instead of fake app content. Keep service-role keys out of browser variables and source control.

## Operations, maintenance, and backups

- **Platform Admin Control Room (`/admin`)**: Restricted server-side and via PostgreSQL RLS/RPCs (`is_platform_admin()`). Provides audited, reversible toggles for maintenance read-only mode, pausing sign-ups, pausing posts/events, and pausing notification delivery, plus org/member suspensions, content report resolution, claim approvals, and the append-only `admin_audit_logs`.
- **Hosting-level maintenance fallback**: An in-app maintenance toggle relies on the Next.js server and Supabase database being reachable. During total outages, enable a static maintenance response at your hosting provider, reverse proxy, or CDN (for example Vercel Edge Config / Middleware or Cloudflare Maintenance Rule).
- **Database backups and restore**: Destructive database restore buttons are intentionally omitted from the application. Perform scheduled backups, snapshot downloads, and Point-in-Time Recovery (PITR) exclusively through the protected Supabase Project Console (`Database > Backups`) after enabling `maintenance_mode` or pausing hosting traffic.
