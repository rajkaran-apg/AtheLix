-- Phase 4: Performance optimization — composite indexes and single-round-trip security-invoker RPCs.

-- 1. Covering & composite indexes for shell bootstrap, feed timelines, and directories
create index if not exists notifications_member_unread_fast_idx
  on public.notifications (member_id)
  where read_at is null;

create index if not exists organization_members_member_idx
  on public.organization_members (member_id, created_at asc);

create index if not exists organization_follows_member_org_idx
  on public.organization_follows (member_id, organization_id);

create index if not exists organizations_listed_active_name_idx
  on public.organizations (name asc)
  where is_listed = true and is_suspended = false;

create index if not exists events_feed_upcoming_idx
  on public.events (organization_id, ends_at, updated_at desc, id desc)
  where status in ('published', 'rescheduled', 'cancelled');

create index if not exists posts_published_recent_idx
  on public.posts (created_at desc, id desc)
  where status = 'published';

create index if not exists player_announcements_recent_idx
  on public.player_announcements (created_at desc, id desc)
  where status = 'published';

create index if not exists member_connections_status_updated_idx
  on public.member_connections (status, updated_at desc);

create index if not exists member_blocks_blocker_idx
  on public.member_blocks (blocker_id, created_at desc);

-- 2. Single-round-trip AppShell bootstrap RPC (security invoker: 100% RLS compliant)
create or replace function public.get_shell_bootstrap()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  prof_json jsonb;
  unread_cnt integer := 0;
  pending_conn_cnt integer := 0;
  managed_json jsonb := '[]'::jsonb;
  controls_json jsonb;
begin
  if uid is null then
    return null;
  end if;

  select to_jsonb(t) into prof_json
  from (
    select
      p.display_name,
      p.discipline,
      p.role,
      p.location,
      p.bio,
      p.onboarding_completed,
      p.email_event_alerts,
      p.is_discoverable,
      p.allow_networking_requests,
      p.is_suspended,
      p.suspended_reason
    from public.profiles p
    where p.id = uid
    limit 1
  ) t;

  select count(*)::integer into unread_cnt
  from public.notifications n
  where n.member_id = uid and n.read_at is null;

  select count(*)::integer into pending_conn_cnt
  from public.member_connections c
  where c.recipient_id = uid and c.status = 'pending';

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', o.id, 'name', o.name, 'role', om.role)
      order by om.created_at asc
    ),
    '[]'::jsonb
  ) into managed_json
  from public.organization_members om
  join public.organizations o on o.id = om.organization_id
  where om.member_id = uid;

  select to_jsonb(pc_row) into controls_json
  from (
    select
      pc.maintenance_mode,
      pc.signups_paused,
      pc.publishing_paused,
      pc.notifications_paused,
      pc.maintenance_message,
      pc.updated_at
    from public.platform_controls pc
    where pc.id = 1
    limit 1
  ) pc_row;

  return jsonb_build_object(
    'profile', prof_json,
    'unread_count', unread_cnt,
    'pending_connections_count', pending_conn_cnt,
    'managed_orgs', managed_json,
    'is_admin', public.is_platform_admin(),
    'is_main_admin', public.is_main_admin(),
    'controls', controls_json
  );
end;
$$;
grant execute on function public.get_shell_bootstrap() to authenticated;

-- 3. Single-round-trip Home feed bundle RPC (security invoker: preserves RLS and active player consent)
create or replace function public.get_home_feed_bundle(
  cursor_at timestamptz default null,
  cursor_id uuid default null,
  page_limit integer default 20
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  safe_limit integer := greatest(1, least(coalesce(page_limit, 20), 50));
  followed_arr uuid[] := array[]::uuid[];
  connected_arr uuid[] := array[]::uuid[];
  pending_out_arr uuid[] := array[]::uuid[];
  pending_or_conn_arr uuid[] := array[]::uuid[];
  orgs_json jsonb := '[]'::jsonb;
  suggestions_json jsonb := '[]'::jsonb;
  feed_json jsonb := '[]'::jsonb;
begin
  if uid is null then
    return null;
  end if;

  select coalesce(array_agg(f.organization_id), array[]::uuid[])
  into followed_arr
  from public.organization_follows f
  where f.member_id = uid;

  select
    coalesce(array_agg(distinct case when c.requester_id = uid then c.recipient_id else c.requester_id end) filter (where c.status = 'accepted'), array[]::uuid[]),
    coalesce(array_agg(distinct c.recipient_id) filter (where c.status = 'pending' and c.requester_id = uid), array[]::uuid[]),
    coalesce(array_agg(distinct case when c.requester_id = uid then c.recipient_id else c.requester_id end), array[]::uuid[])
  into connected_arr, pending_out_arr, pending_or_conn_arr
  from public.member_connections c
  where (c.requester_id = uid or c.recipient_id = uid)
    and c.status in ('pending', 'accepted');

  select coalesce(jsonb_agg(to_jsonb(org_row)), '[]'::jsonb)
  into orgs_json
  from (
    select
      o.id,
      o.name,
      o.sport_or_game,
      o.organization_type,
      o.claim_status,
      o.description,
      o.location
    from public.organizations o
    where o.is_listed = true
      and o.is_suspended = false
    order by o.name asc
    limit 8
  ) org_row;

  select coalesce(jsonb_agg(to_jsonb(cand_row)), '[]'::jsonb)
  into suggestions_json
  from (
    select
      p.id,
      p.display_name,
      p.role,
      p.discipline,
      p.allow_networking_requests
    from public.profiles p
    where p.onboarding_completed = true
      and p.is_discoverable = true
      and p.is_suspended = false
      and p.display_name is not null
      and p.id <> uid
      and not (p.id = any(pending_or_conn_arr))
      and not exists (
        select 1 from public.member_blocks b
        where (b.blocker_id = uid and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = uid)
      )
    order by p.updated_at desc
    limit 2
  ) cand_row;

  select coalesce(jsonb_agg(to_jsonb(feed_row)), '[]'::jsonb)
  into feed_json
  from (
    select *
    from (
      (
        select
          'post'::text as kind,
          p.id,
          p.created_at as time,
          p.organization_id,
          p.body,
          null::text as title,
          null::text as description,
          null::timestamptz as starts_at,
          null::timestamptz as ends_at,
          null::text as time_zone,
          null::text as status,
          null::text as location,
          null::uuid as player_id,
          null::text as message,
          null::uuid as author_id,
          null::text as audience,
          jsonb_build_object('id', o.id, 'name', o.name, 'sport_or_game', o.sport_or_game) as organizations,
          null::jsonb as profile
        from public.posts p
        join public.organizations o on o.id = p.organization_id
        where p.organization_id = any(followed_arr)
          and p.status = 'published'
          and (cursor_at is null or p.created_at < cursor_at or (p.created_at = cursor_at and p.id < cursor_id))
        order by p.created_at desc, p.id desc
        limit safe_limit + 1
      )
      union all
      (
        select
          'player'::text as kind,
          pa.id,
          pa.created_at as time,
          pa.organization_id,
          null::text as body,
          null::text as title,
          null::text as description,
          null::timestamptz as starts_at,
          null::timestamptz as ends_at,
          null::text as time_zone,
          null::text as status,
          null::text as location,
          pa.player_id,
          pa.message,
          null::uuid as author_id,
          null::text as audience,
          jsonb_build_object('id', o.id, 'name', o.name, 'sport_or_game', o.sport_or_game) as organizations,
          jsonb_build_object('id', pr.id, 'display_name', pr.display_name, 'discipline', pr.discipline, 'role', pr.role) as profile
        from public.player_announcements pa
        join public.organizations o on o.id = pa.organization_id
        left join public.profiles pr on pr.id = pa.player_id
        where pa.organization_id = any(followed_arr)
          and pa.status = 'published'
          and (cursor_at is null or pa.created_at < cursor_at or (pa.created_at = cursor_at and pa.id < cursor_id))
        order by pa.created_at desc, pa.id desc
        limit safe_limit + 1
      )
      union all
      (
        select
          'event'::text as kind,
          e.id,
          e.updated_at as time,
          e.organization_id,
          null::text as body,
          e.title,
          e.description,
          e.starts_at,
          e.ends_at,
          e.time_zone,
          e.status::text,
          e.location,
          null::uuid as player_id,
          null::text as message,
          null::uuid as author_id,
          null::text as audience,
          jsonb_build_object('id', o.id, 'name', o.name, 'sport_or_game', o.sport_or_game) as organizations,
          null::jsonb as profile
        from public.events e
        join public.organizations o on o.id = e.organization_id
        where e.organization_id = any(followed_arr)
          and e.status in ('published', 'rescheduled', 'cancelled')
          and e.ends_at >= now()
          and (cursor_at is null or e.updated_at < cursor_at or (e.updated_at = cursor_at and e.id < cursor_id))
        order by e.updated_at desc, e.id desc
        limit safe_limit + 1
      )
      union all
      (
        select
          'member_post'::text as kind,
          mp.id,
          mp.created_at as time,
          null::uuid as organization_id,
          mp.body,
          null::text as title,
          null::text as description,
          null::timestamptz as starts_at,
          null::timestamptz as ends_at,
          null::text as time_zone,
          null::text as status,
          null::text as location,
          null::uuid as player_id,
          null::text as message,
          mp.author_id,
          mp.audience,
          null::jsonb as organizations,
          jsonb_build_object('id', pr.id, 'display_name', pr.display_name, 'discipline', pr.discipline, 'role', pr.role) as profile
        from public.member_posts mp
        left join public.profiles pr on pr.id = mp.author_id
        where mp.status = 'published'
          and (mp.author_id = uid or mp.author_id = any(connected_arr))
          and (cursor_at is null or mp.created_at < cursor_at or (mp.created_at = cursor_at and mp.id < cursor_id))
        order by mp.created_at desc, mp.id desc
        limit safe_limit + 1
      )
    ) merged
    order by merged.time desc, merged.id desc
    limit safe_limit + 1
  ) feed_row;

  return jsonb_build_object(
    'followed_ids', to_jsonb(followed_arr),
    'connected_count', coalesce(array_length(connected_arr, 1), 0),
    'pending_outgoing_ids', to_jsonb(pending_out_arr),
    'organizations', orgs_json,
    'member_suggestions', suggestions_json,
    'feed_items', feed_json
  );
end;
$$;
grant execute on function public.get_home_feed_bundle(timestamptz, uuid, integer) to authenticated;

-- 4. Single-round-trip Explore directory RPC
create or replace function public.get_explore_directory()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  orgs_json jsonb := '[]'::jsonb;
  followed_arr uuid[] := array[]::uuid[];
  members_json jsonb := '[]'::jsonb;
  athletes_json jsonb := '[]'::jsonb;
begin
  if uid is null then
    return null;
  end if;

  select coalesce(array_agg(f.organization_id), array[]::uuid[])
  into followed_arr
  from public.organization_follows f
  where f.member_id = uid;

  select coalesce(jsonb_agg(to_jsonb(org_row)), '[]'::jsonb)
  into orgs_json
  from (
    select
      o.id,
      o.name,
      o.sport_or_game,
      o.organization_type,
      o.claim_status,
      o.description,
      o.location,
      o.website_url,
      o.source_url,
      o.last_verified_at
    from public.organizations o
    where o.is_listed = true
      and o.is_suspended = false
    order by o.name asc
  ) org_row;

  select coalesce(jsonb_agg(to_jsonb(member_row)), '[]'::jsonb)
  into members_json
  from (
    select
      p.id,
      p.display_name,
      p.discipline,
      p.role,
      p.location,
      p.bio,
      p.allow_networking_requests,
      case
        when c.id is null then 'none'
        when c.status = 'accepted' then 'accepted'
        when c.requester_id = uid then 'pending_outgoing'
        else 'pending_incoming'
      end as "connectionStatus",
      c.id as "connectionId"
    from public.profiles p
    left join public.member_connections c
      on c.status in ('pending', 'accepted')
     and ((c.requester_id = uid and c.recipient_id = p.id)
       or (c.recipient_id = uid and c.requester_id = p.id))
    where p.onboarding_completed = true
      and p.is_discoverable = true
      and p.is_suspended = false
      and p.display_name is not null
      and p.id <> uid
      and not exists (
        select 1 from public.member_blocks b
        where (b.blocker_id = uid and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = uid)
      )
    order by p.display_name asc
    limit 100
  ) member_row;

  select coalesce(jsonb_agg(to_jsonb(athlete_row)), '[]'::jsonb)
  into athletes_json
  from (
    select
      a.id,
      a.display_name,
      a.sport_or_game,
      a.role_summary,
      a.affiliation,
      a.location,
      a.summary,
      a.source_url,
      a.last_verified_at
    from public.public_athlete_listings a
    where a.claim_status = 'unclaimed'
    order by a.display_name asc
  ) athlete_row;

  return jsonb_build_object(
    'organizations', orgs_json,
    'followed_ids', to_jsonb(followed_arr),
    'members', members_json,
    'athletes', athletes_json
  );
end;
$$;
grant execute on function public.get_explore_directory() to authenticated;

-- 5. Single-round-trip Network hub RPC
create or replace function public.get_network_hub()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  conn_json jsonb := '[]'::jsonb;
  blocks_json jsonb := '[]'::jsonb;
  posts_json jsonb := '[]'::jsonb;
begin
  if uid is null then
    return null;
  end if;

  select coalesce(jsonb_agg(to_jsonb(conn_row)), '[]'::jsonb)
  into conn_json
  from (
    select
      c.id,
      c.requester_id,
      c.recipient_id,
      c.status,
      c.created_at,
      c.updated_at,
      jsonb_build_object(
        'id', p.id,
        'display_name', p.display_name,
        'role', p.role,
        'discipline', p.discipline,
        'location', p.location
      ) as other_profile
    from public.member_connections c
    left join public.profiles p
      on p.id = case when c.requester_id = uid then c.recipient_id else c.requester_id end
    where (c.requester_id = uid or c.recipient_id = uid)
      and c.status in ('pending', 'accepted')
    order by c.updated_at desc
  ) conn_row;

  select coalesce(jsonb_agg(to_jsonb(block_row)), '[]'::jsonb)
  into blocks_json
  from (
    select
      b.blocked_id,
      b.created_at,
      jsonb_build_object(
        'id', p.id,
        'display_name', p.display_name,
        'role', p.role,
        'discipline', p.discipline,
        'location', p.location
      ) as blocked_profile
    from public.member_blocks b
    left join public.profiles p on p.id = b.blocked_id
    where b.blocker_id = uid
    order by b.created_at desc
  ) block_row;

  select coalesce(jsonb_agg(to_jsonb(post_row)), '[]'::jsonb)
  into posts_json
  from (
    select mp.id, mp.body, mp.audience, mp.created_at
    from public.member_posts mp
    where mp.author_id = uid
      and mp.status = 'published'
    order by mp.created_at desc
    limit 10
  ) post_row;

  return jsonb_build_object(
    'connections', conn_json,
    'blocks', blocks_json,
    'own_posts', posts_json
  );
end;
$$;
grant execute on function public.get_network_hub() to authenticated;
