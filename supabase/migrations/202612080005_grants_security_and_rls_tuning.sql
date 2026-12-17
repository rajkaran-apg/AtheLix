-- Phase 5: Explicit Data API table grants, RLS policy consolidation, FK covering indexes, and function EXECUTE hardening.

-- 1. Ensure PostgREST roles (anon / authenticated) have required table privileges (RLS still enforces row-level authorization)
grant select on public.platform_controls to anon, authenticated;
grant select on public.public_athlete_listings to authenticated;
grant select, insert on public.athlete_claim_requests to authenticated;
grant select, insert on public.content_reports to authenticated;
grant select, insert, delete on public.member_blocks to authenticated;
grant select, insert, update, delete on public.member_connections to authenticated;
grant select, insert, update, delete on public.member_posts to authenticated;
grant select, insert on public.admin_audit_logs to authenticated;
grant select on public.platform_admins to authenticated;

-- 2. Consolidate overlapping permissive RLS policies (resolves multiple_permissive_policies linter warnings)
-- announcement_consents
drop policy if exists "Members manage own announcement consent" on public.announcement_consents;
drop policy if exists "Organization staff view active player consents" on public.announcement_consents;
drop policy if exists "View own or org active consents" on public.announcement_consents;
create policy "View own or org active consents"
  on public.announcement_consents for select to authenticated
  using (
    player_id = (select auth.uid())
    or (public.is_org_editor(organization_id) and revoked_at is null)
  );
drop policy if exists "Players insert own announcement consent" on public.announcement_consents;
create policy "Players insert own announcement consent"
  on public.announcement_consents for insert to authenticated
  with check (player_id = (select auth.uid()));
drop policy if exists "Players update own announcement consent" on public.announcement_consents;
create policy "Players update own announcement consent"
  on public.announcement_consents for update to authenticated
  using (player_id = (select auth.uid()))
  with check (player_id = (select auth.uid()));
drop policy if exists "Players delete own announcement consent" on public.announcement_consents;
create policy "Players delete own announcement consent"
  on public.announcement_consents for delete to authenticated
  using (player_id = (select auth.uid()));

-- member_blocks
drop policy if exists "Members view own blocks" on public.member_blocks;
drop policy if exists "Members manage own blocks" on public.member_blocks;
create policy "Members view own blocks"
  on public.member_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
drop policy if exists "Members create own blocks" on public.member_blocks;
create policy "Members create own blocks"
  on public.member_blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));
drop policy if exists "Members remove own blocks" on public.member_blocks;
create policy "Members remove own blocks"
  on public.member_blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- organization_members
drop policy if exists "Organization admins manage staff" on public.organization_members;
drop policy if exists "Organization admins insert staff" on public.organization_members;
create policy "Organization admins insert staff"
  on public.organization_members for insert to authenticated
  with check (public.is_org_editor(organization_id));
drop policy if exists "Organization admins update staff" on public.organization_members;
create policy "Organization admins update staff"
  on public.organization_members for update to authenticated
  using (public.is_org_editor(organization_id))
  with check (public.is_org_editor(organization_id));
drop policy if exists "Organization admins delete staff" on public.organization_members;
create policy "Organization admins delete staff"
  on public.organization_members for delete to authenticated
  using (public.is_org_editor(organization_id));

-- profiles
drop policy if exists "Members view own profile" on public.profiles;
drop policy if exists "Members discover completed profiles" on public.profiles;
drop policy if exists "View own or discoverable profiles" on public.profiles;
create policy "View own or discoverable profiles"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (onboarding_completed and not is_suspended)
    or public.is_platform_admin()
  );

-- 3. Covering indexes for all unindexed foreign keys
create index if not exists admin_audit_logs_actor_idx on public.admin_audit_logs (actor_id);
create index if not exists announcement_consents_org_idx on public.announcement_consents (organization_id);
create index if not exists athlete_claim_requests_requester_idx on public.athlete_claim_requests (requester_id);
create index if not exists athlete_claim_requests_reviewed_by_idx on public.athlete_claim_requests (reviewed_by);
create index if not exists content_reports_reporter_idx on public.content_reports (reporter_id);
create index if not exists content_reports_resolved_by_idx on public.content_reports (resolved_by);
create index if not exists events_author_idx on public.events (author_id);
create index if not exists member_blocks_blocked_idx on public.member_blocks (blocked_id);
create index if not exists notifications_event_idx on public.notifications (event_id);
create index if not exists notifications_org_idx on public.notifications (organization_id);
create index if not exists organization_requests_org_idx on public.organization_requests (organization_id);
create index if not exists organization_requests_target_org_idx on public.organization_requests (target_organization_id);
create index if not exists platform_admins_granted_by_idx on public.platform_admins (granted_by);
create index if not exists platform_controls_updated_by_idx on public.platform_controls (updated_by);
create index if not exists player_announcements_author_idx on public.player_announcements (author_id);
create index if not exists player_announcements_player_idx on public.player_announcements (player_id);
create index if not exists posts_author_idx on public.posts (author_id);
create index if not exists public_athlete_listings_claimed_by_idx on public.public_athlete_listings (claimed_by);

-- 4. Lock down EXECUTE grants on SECURITY DEFINER triggers and RPCs (removes anon exposure)
revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke all on function public.cleanup_connections_on_block() from public, anon, authenticated;
revoke all on function public.enforce_member_connection_transition() from public, anon, authenticated;
revoke all on function public.enforce_publishing_controls() from public, anon, authenticated;
revoke all on function public.notify_followers_of_event() from public, anon, authenticated;
revoke all on function public.notify_followers_of_player_announcement() from public, anon, authenticated;
revoke all on function public.notify_on_connection_change() from public, anon, authenticated;
revoke all on function public.validate_player_announcement_consent() from public, anon, authenticated;

revoke all on function public.are_members_connected(uuid, uuid) from public, anon;
grant execute on function public.are_members_connected(uuid, uuid) to authenticated;

revoke all on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

revoke all on function public.is_org_editor(uuid) from public, anon;
grant execute on function public.is_org_editor(uuid) to authenticated;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

revoke all on function public.is_main_admin() from public, anon;
grant execute on function public.is_main_admin() to authenticated;

revoke all on function public.grant_platform_moderator(uuid, text) from public, anon;
grant execute on function public.grant_platform_moderator(uuid, text) to authenticated;

revoke all on function public.revoke_platform_moderator(uuid, text) from public, anon;
grant execute on function public.revoke_platform_moderator(uuid, text) to authenticated;

revoke all on function public.resolve_content_report(uuid, text, text) from public, anon;
grant execute on function public.resolve_content_report(uuid, text, text) to authenticated;

revoke all on function public.review_athlete_claim(uuid, boolean, text) from public, anon;
grant execute on function public.review_athlete_claim(uuid, boolean, text) to authenticated;

revoke all on function public.review_organization_request(uuid, boolean, text) from public, anon;
grant execute on function public.review_organization_request(uuid, boolean, text) to authenticated;

revoke all on function public.set_member_suspension(uuid, boolean, text) from public, anon;
grant execute on function public.set_member_suspension(uuid, boolean, text) to authenticated;

revoke all on function public.set_organization_suspension(uuid, boolean, text) from public, anon;
grant execute on function public.set_organization_suspension(uuid, boolean, text) to authenticated;

revoke all on function public.set_platform_control(text, boolean, text) from public, anon;
grant execute on function public.set_platform_control(text, boolean, text) to authenticated;

revoke all on function public.get_shell_bootstrap() from public, anon;
grant execute on function public.get_shell_bootstrap() to authenticated;

revoke all on function public.get_home_feed_bundle(timestamptz, uuid, integer) from public, anon;
grant execute on function public.get_home_feed_bundle(timestamptz, uuid, integer) to authenticated;

revoke all on function public.get_explore_directory() from public, anon;
grant execute on function public.get_explore_directory() to authenticated;

revoke all on function public.get_network_hub() from public, anon;
grant execute on function public.get_network_hub() to authenticated;
