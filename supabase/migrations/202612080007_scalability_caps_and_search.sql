-- Phase 7: Large-database scalability bounds, server-side search in Explore, and cursor index coverage.

create index if not exists notifications_member_cursor_idx
  on public.notifications (member_id, created_at desc, id desc);

create or replace function public.get_explore_directory(search_query text default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  q text := nullif(btrim(coalesce(search_query, '')), '');
  like_q text := null;
  orgs_json jsonb := '[]'::jsonb;
  followed_arr uuid[] := array[]::uuid[];
  members_json jsonb := '[]'::jsonb;
  athletes_json jsonb := '[]'::jsonb;
begin
  if uid is null then
    return null;
  end if;

  if q is not null then
    like_q := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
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
      and (
        like_q is null
        or o.name ilike like_q escape '\'
        or o.sport_or_game ilike like_q escape '\'
        or coalesce(o.location, '') ilike like_q escape '\'
        or coalesce(o.website_url, '') ilike like_q escape '\'
      )
    order by o.name asc
    limit 250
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
      and (
        like_q is null
        or p.display_name ilike like_q escape '\'
        or coalesce(p.discipline, '') ilike like_q escape '\'
        or coalesce(p.role, '') ilike like_q escape '\'
        or coalesce(p.location, '') ilike like_q escape '\'
      )
      and not exists (
        select 1 from public.member_blocks b
        where (b.blocker_id = uid and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = uid)
      )
    order by p.display_name asc
    limit 150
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
      and (
        like_q is null
        or a.display_name ilike like_q escape '\'
        or a.sport_or_game ilike like_q escape '\'
        or coalesce(a.affiliation, '') ilike like_q escape '\'
        or coalesce(a.location, '') ilike like_q escape '\'
      )
    order by a.display_name asc
    limit 100
  ) athlete_row;

  return jsonb_build_object(
    'organizations', orgs_json,
    'followed_ids', to_jsonb(followed_arr),
    'members', members_json,
    'athletes', athletes_json
  );
end;
$$;
revoke all on function public.get_explore_directory(text) from public, anon;
grant execute on function public.get_explore_directory(text) to authenticated;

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
        'location', p.location,
        'avatar_path', p.avatar_path
      ) as other_profile
    from public.member_connections c
    left join public.profiles p
      on p.id = case when c.requester_id = uid then c.recipient_id else c.requester_id end
    where (c.requester_id = uid or c.recipient_id = uid)
      and c.status in ('pending', 'accepted')
    order by c.updated_at desc
    limit 250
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
        'location', p.location,
        'avatar_path', p.avatar_path
      ) as blocked_profile
    from public.member_blocks b
    left join public.profiles p on p.id = b.blocked_id
    where b.blocker_id = uid
    order by b.created_at desc
    limit 100
  ) block_row;

  select coalesce(jsonb_agg(to_jsonb(post_row)), '[]'::jsonb)
  into posts_json
  from (
    select mp.id, mp.body, coalesce(mp.attachments, '[]'::jsonb) as attachments, mp.audience, mp.created_at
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
revoke all on function public.get_network_hub() from public, anon;
grant execute on function public.get_network_hub() to authenticated;
