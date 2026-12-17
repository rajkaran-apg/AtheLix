-- Phase 2: Real directory listings, member networking, member posts, content reports, and platform admin control room.

-- 1. Platform-wide incident & safety controls (single-row config)
create table if not exists public.platform_controls (
  id integer primary key default 1 check (id = 1),
  maintenance_mode boolean not null default false,
  signups_paused boolean not null default false,
  publishing_paused boolean not null default false,
  notifications_paused boolean not null default false,
  maintenance_message text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.platform_controls (id) values (1) on conflict (id) do nothing;

alter table public.platform_controls enable row level security;
drop policy if exists "Anyone can read platform controls" on public.platform_controls;
create policy "Anyone can read platform controls"
  on public.platform_controls for select to anon, authenticated
  using (true);

-- 2. Immutable Platform Admin audit log
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  reason text not null check (char_length(trim(reason)) >= 3),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc, id desc);

alter table public.admin_audit_logs enable row level security;
drop policy if exists "Platform admins read audit logs" on public.admin_audit_logs;
create policy "Platform admins read audit logs"
  on public.admin_audit_logs for select to authenticated
  using (public.is_platform_admin());
drop policy if exists "Platform admins insert audit logs" on public.admin_audit_logs;
create policy "Platform admins insert audit logs"
  on public.admin_audit_logs for insert to authenticated
  with check (public.is_platform_admin() and actor_id = (select auth.uid()));

-- 3. Extend organizations for directory metadata, claim status, and suspensions
alter table public.organizations
  add column if not exists organization_type text not null default 'club' check (organization_type in ('government', 'club', 'league', 'team', 'esports')),
  add column if not exists claim_status text not null default 'verified' check (claim_status in ('unclaimed', 'claimed', 'verified')),
  add column if not exists website_url text,
  add column if not exists source_url text,
  add column if not exists last_verified_at timestamptz,
  add column if not exists is_suspended boolean not null default false,
  add column if not exists suspended_reason text,
  add column if not exists suspended_at timestamptz;

create index if not exists organizations_directory_idx
  on public.organizations (is_listed, is_suspended, organization_type, claim_status, name);

-- Extend organization_requests to support both new listing requests and claiming existing unclaimed listings
alter table public.organization_requests
  add column if not exists request_kind text not null default 'new_listing' check (request_kind in ('new_listing', 'claim')),
  add column if not exists target_organization_id uuid references public.organizations(id) on delete cascade,
  add column if not exists organization_type text not null default 'club' check (organization_type in ('government', 'club', 'league', 'team', 'esports')),
  add column if not exists requested_website_url text,
  add column if not exists evidence_note text;

create unique index if not exists one_pending_claim_per_org_requester
  on public.organization_requests (requester_id, target_organization_id)
  where status = 'pending' and target_organization_id is not null;

-- Update organizations RLS to respect suspensions and platform admin visibility
drop policy if exists "Members view listed organizations" on public.organizations;
create policy "Members view listed organizations"
  on public.organizations for select to authenticated
  using ((is_listed and not is_suspended) or public.is_org_editor(id) or public.is_platform_admin());

drop policy if exists "Organization admins update organization" on public.organizations;
create policy "Organization admins update organization"
  on public.organizations for update to authenticated
  using (public.is_org_editor(id) and not is_suspended)
  with check (public.is_org_editor(id) and not is_suspended);

drop policy if exists "Members manage own follows" on public.organization_follows;
create policy "Members manage own follows"
  on public.organization_follows for all to authenticated
  using (member_id = (select auth.uid()))
  with check (
    member_id = (select auth.uid())
    and exists (
      select 1 from public.organizations o
      where o.id = organization_id and o.is_listed and not o.is_suspended
    )
    and not exists (
      select 1 from public.platform_controls pc where pc.id = 1 and pc.maintenance_mode
    )
  );

-- 4. Curated starter set of genuine sports and esports public organization directory listings (unclaimed)
insert into public.organizations (
  name, slug, sport_or_game, organization_type, claim_status, description, location, website_url, source_url, last_verified_at, is_listed, verified_at
) values
  (
    'Sports Authority of India (SAI)',
    'sports-authority-of-india',
    'Athletics & Multi-sport',
    'government',
    'unclaimed',
    'Apex national sports body under the Ministry of Youth Affairs and Sports, Government of India, supporting national coaching camps, academies, and athlete development.',
    'New Delhi, India',
    'https://sportsauthorityofindia.nic.in/sai_new/',
    'https://sportsauthorityofindia.nic.in/sai_new/',
    now(),
    true,
    null
  ),
  (
    'All India Football Federation (AIFF)',
    'all-india-football-federation',
    'Football',
    'government',
    'unclaimed',
    'National governing body for association football in India, overseeing national teams, domestic leagues, and player registration.',
    'New Delhi, India',
    'https://the-aiff.com/',
    'https://the-aiff.com/',
    now(),
    true,
    null
  ),
  (
    'Board of Control for Cricket in India (BCCI)',
    'bcci-cricket',
    'Cricket',
    'government',
    'unclaimed',
    'National governing body for cricket in India, administering domestic tournaments and national representative squads.',
    'Mumbai, India',
    'https://www.bcci.tv/',
    'https://www.bcci.tv/',
    now(),
    true,
    null
  ),
  (
    'Badminton Association of India (BAI)',
    'badminton-association-of-india',
    'Badminton',
    'government',
    'unclaimed',
    'Governing body for badminton in India affiliated with the Badminton World Federation and Indian Olympic Association.',
    'New Delhi, India',
    'https://www.badmintonindia.org/',
    'https://www.badmintonindia.org/',
    now(),
    true,
    null
  ),
  (
    'Premier League',
    'premier-league',
    'Football',
    'league',
    'unclaimed',
    'Top tier of the English football league system comprising twenty member clubs across England and Wales.',
    'London, United Kingdom',
    'https://www.premierleague.com/',
    'https://www.premierleague.com/',
    now(),
    true,
    null
  ),
  (
    'National Basketball Association (NBA)',
    'nba-basketball',
    'Basketball',
    'league',
    'unclaimed',
    'North American professional basketball league featuring thirty member franchises across Eastern and Western Conferences.',
    'New York, United States',
    'https://www.nba.com/',
    'https://www.nba.com/',
    now(),
    true,
    null
  ),
  (
    'VALORANT Champions Tour (VCT)',
    'valorant-champions-tour',
    'VALORANT',
    'esports',
    'unclaimed',
    'Official global esports competition circuit for VALORANT operated by Riot Games across Americas, EMEA, Pacific, and China.',
    'Global',
    'https://valorantesports.com/',
    'https://valorantesports.com/',
    now(),
    true,
    null
  ),
  (
    'ESL FACEIT Group',
    'esl-faceit-group',
    'Counter-Strike 2',
    'esports',
    'unclaimed',
    'International esports organizer operating Counter-Strike, Dota 2, and competitive gaming circuits worldwide.',
    'Global',
    'https://eslfaceitgroup.com/',
    'https://eslfaceitgroup.com/',
    now(),
    true,
    null
  ),
  (
    'Team Liquid',
    'team-liquid',
    'League of Legends',
    'team',
    'unclaimed',
    'Multi-regional professional esports organization fielding rosters in League of Legends, Counter-Strike 2, Dota 2, and VALORANT.',
    'Global',
    'https://www.teamliquid.com/',
    'https://www.teamliquid.com/',
    now(),
    true,
    null
  ),
  (
    'NODWIN Gaming',
    'nodwin-gaming',
    'Esports',
    'esports',
    'unclaimed',
    'South Asian esports and gaming tournament organizer hosting collegiate and regional competitive events.',
    'Gurugram, India',
    'https://nodwingaming.com/',
    'https://nodwingaming.com/',
    now(),
    true,
    null
  )
on conflict (slug) do nothing;

-- 5. Unclaimed Public Athlete Listings & Claim Requests
create table if not exists public.public_athlete_listings (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 120),
  slug text not null unique,
  sport_or_game text not null,
  role_summary text not null,
  affiliation text,
  location text,
  summary text,
  source_url text not null,
  last_verified_at timestamptz not null default now(),
  claim_status text not null default 'unclaimed' check (claim_status in ('unclaimed', 'claimed')),
  claimed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists public_athlete_listings_search_idx
  on public.public_athlete_listings (claim_status, sport_or_game, display_name);

alter table public.public_athlete_listings enable row level security;
drop policy if exists "Authenticated members view athlete listings" on public.public_athlete_listings;
create policy "Authenticated members view athlete listings"
  on public.public_athlete_listings for select to authenticated
  using (true);

create table if not exists public.athlete_claim_requests (
  id uuid primary key default gen_random_uuid(),
  athlete_listing_id uuid not null references public.public_athlete_listings(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  proof_url text,
  note text check (note is null or char_length(note) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists one_pending_athlete_claim
  on public.athlete_claim_requests (athlete_listing_id, requester_id)
  where status = 'pending';

alter table public.athlete_claim_requests enable row level security;
drop policy if exists "Requesters and admins view athlete claims" on public.athlete_claim_requests;
create policy "Requesters and admins view athlete claims"
  on public.athlete_claim_requests for select to authenticated
  using (requester_id = (select auth.uid()) or public.is_platform_admin());

drop policy if exists "Members submit athlete claim requests" on public.athlete_claim_requests;
create policy "Members submit athlete claim requests"
  on public.athlete_claim_requests for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
    and not exists (select 1 from public.platform_controls pc where pc.id = 1 and pc.maintenance_mode)
  );

insert into public.public_athlete_listings (
  display_name, slug, sport_or_game, role_summary, affiliation, location, summary, source_url, last_verified_at, claim_status
) values
  (
    'Neeraj Chopra',
    'neeraj-chopra',
    'Athletics',
    'Javelin Throw · Track & Field',
    'World Athletics / Indian Athletics',
    'India',
    'Olympic gold medalist (Tokyo 2020) and silver medalist (Paris 2024) in men''s javelin throw, and 2023 World Athletics Champion.',
    'https://worldathletics.org/athletes/india/neeraj-chopra-14549089',
    now(),
    'unclaimed'
  ),
  (
    'P. V. Sindhu',
    'pv-sindhu',
    'Badminton',
    'Women''s Singles · Badminton',
    'Badminton World Federation / BAI',
    'India',
    'Two-time Olympic medalist (Rio 2016 silver, Tokyo 2020 bronze) and 2019 BWF World Champion.',
    'https://bwfbadminton.com/',
    now(),
    'unclaimed'
  ),
  (
    'Sunil Chhetri',
    'sunil-chhetri',
    'Football',
    'Forward · Association Football',
    'All India Football Federation (AIFF)',
    'India',
    'Former Indian national football team captain and seven-time AIFF Player of the Year.',
    'https://the-aiff.com/',
    now(),
    'unclaimed'
  ),
  (
    'Lee "Faker" Sang-hyeok',
    'lee-sang-hyeok-faker',
    'League of Legends',
    'Mid Laner · Esports',
    'Riot Games / LCK',
    'Seoul, South Korea',
    'Professional League of Legends competitor and multi-time World Champion.',
    'https://www.riotgames.com/',
    now(),
    'unclaimed'
  )
on conflict (slug) do nothing;

-- 6. Extend profiles for discoverability, networking privacy, and admin suspension
alter table public.profiles
  add column if not exists is_discoverable boolean not null default true,
  add column if not exists allow_networking_requests boolean not null default true,
  add column if not exists is_suspended boolean not null default false,
  add column if not exists suspended_reason text,
  add column if not exists suspended_at timestamptz;

create index if not exists profiles_discoverable_idx
  on public.profiles (onboarding_completed, is_discoverable, is_suspended, display_name);

drop policy if exists "Members discover completed profiles" on public.profiles;
create policy "Members discover completed profiles"
  on public.profiles for select to authenticated
  using ((onboarding_completed and not is_suspended) or public.is_platform_admin());

-- 7. Member-to-member blocks and connections
create table if not exists public.member_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint no_self_block check (blocker_id <> blocked_id)
);

alter table public.member_blocks enable row level security;
drop policy if exists "Members view own blocks" on public.member_blocks;
create policy "Members view own blocks"
  on public.member_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
drop policy if exists "Members manage own blocks" on public.member_blocks;
create policy "Members manage own blocks"
  on public.member_blocks for all to authenticated
  using (blocker_id = (select auth.uid()))
  with check (blocker_id = (select auth.uid()));

create table if not exists public.member_connections (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_self_connection check (requester_id <> recipient_id)
);

create unique index if not exists unique_active_connection_pair
  on public.member_connections (least(requester_id, recipient_id), greatest(requester_id, recipient_id))
  where status in ('pending', 'accepted');

create index if not exists member_connections_recipient_idx
  on public.member_connections (recipient_id, status, updated_at desc);

create index if not exists member_connections_requester_idx
  on public.member_connections (requester_id, status, updated_at desc);

create or replace function public.is_blocked_between(user_a uuid, user_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.member_blocks b
    where (b.blocker_id = user_a and b.blocked_id = user_b)
       or (b.blocker_id = user_b and b.blocked_id = user_a)
  );
$$;

create or replace function public.are_members_connected(user_a uuid, user_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.member_connections c
    where c.status = 'accepted'
      and ((c.requester_id = user_a and c.recipient_id = user_b)
        or (c.requester_id = user_b and c.recipient_id = user_a))
  );
$$;

alter table public.member_connections enable row level security;

drop policy if exists "Members view own connections" on public.member_connections;
create policy "Members view own connections"
  on public.member_connections for select to authenticated
  using (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()));

drop policy if exists "Members send connection requests" on public.member_connections;
create policy "Members send connection requests"
  on public.member_connections for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
    and not public.is_blocked_between(requester_id, recipient_id)
    and exists (
      select 1 from public.profiles p
      where p.id = recipient_id
        and p.onboarding_completed
        and not p.is_suspended
        and p.allow_networking_requests
    )
    and exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid())
        and me.onboarding_completed
        and not me.is_suspended
    )
    and not exists (
      select 1 from public.platform_controls pc where pc.id = 1 and pc.maintenance_mode
    )
  );

drop policy if exists "Participants update connection status" on public.member_connections;
create policy "Participants update connection status"
  on public.member_connections for update to authenticated
  using (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()))
  with check (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()));

drop policy if exists "Participants remove connections" on public.member_connections;
create policy "Participants remove connections"
  on public.member_connections for delete to authenticated
  using (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()));

create or replace function public.enforce_member_connection_transition()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
begin
  if new.requester_id <> old.requester_id or new.recipient_id <> old.recipient_id then
    raise exception 'Connection participants cannot be changed';
  end if;
  if old.status <> 'pending' then
    raise exception 'Only pending connection requests can transition status';
  end if;
  if new.status in ('accepted', 'declined') then
    if actor <> old.recipient_id then
      raise exception 'Only the recipient can accept or decline a connection request';
    end if;
  elsif new.status = 'cancelled' then
    if actor <> old.requester_id then
      raise exception 'Only the sender can cancel a pending connection request';
    end if;
  else
    raise exception 'Invalid connection status transition';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists member_connection_transition on public.member_connections;
create trigger member_connection_transition
  before update on public.member_connections
  for each row execute procedure public.enforce_member_connection_transition();

create or replace function public.cleanup_connections_on_block()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.member_connections c
  where ((c.requester_id = new.blocker_id and c.recipient_id = new.blocked_id)
      or (c.requester_id = new.blocked_id and c.recipient_id = new.blocker_id))
    and c.status in ('pending', 'accepted');
  return new;
end;
$$;

drop trigger if exists member_block_cleanup on public.member_blocks;
create trigger member_block_cleanup
  after insert on public.member_blocks
  for each row execute procedure public.cleanup_connections_on_block();

create or replace function public.notify_on_connection_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor_name text;
  paused boolean := false;
begin
  select coalesce(notifications_paused, false) into paused from public.platform_controls where id = 1;
  if paused then return new; end if;

  if tg_op = 'INSERT' and new.status = 'pending' then
    select display_name into actor_name from public.profiles where id = new.requester_id;
    insert into public.notifications (member_id, kind, title, body, dedupe_key)
    values (
      new.recipient_id,
      'system',
      'New networking request',
      coalesce(actor_name, 'A community member') || ' sent you a connection request.',
      'connection-req:' || new.id::text
    )
    on conflict (member_id, dedupe_key) do nothing;
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    select display_name into actor_name from public.profiles where id = new.recipient_id;
    insert into public.notifications (member_id, kind, title, body, dedupe_key)
    values (
      new.requester_id,
      'system',
      'Connection accepted',
      coalesce(actor_name, 'A community member') || ' accepted your connection request.',
      'connection-acc:' || new.id::text
    )
    on conflict (member_id, dedupe_key) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists member_connection_notifications on public.member_connections;
create trigger member_connection_notifications
  after insert or update on public.member_connections
  for each row execute procedure public.notify_on_connection_change();

-- 8. Member posts with explicit audience controls
create table if not exists public.member_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  audience text not null default 'connections' check (audience in ('connections', 'public', 'private')),
  status public.post_status not null default 'published',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists member_posts_feed_idx
  on public.member_posts (created_at desc, id desc)
  where status = 'published';

create index if not exists member_posts_author_idx
  on public.member_posts (author_id, created_at desc, id desc)
  where status = 'published';

alter table public.member_posts enable row level security;

drop policy if exists "View member posts by audience" on public.member_posts;
create policy "View member posts by audience"
  on public.member_posts for select to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_platform_admin()
    or (
      status = 'published'
      and not public.is_blocked_between(author_id, (select auth.uid()))
      and exists (select 1 from public.profiles p where p.id = author_id and not p.is_suspended)
      and (
        audience = 'public'
        or (audience = 'connections' and public.are_members_connected(author_id, (select auth.uid())))
      )
    )
  );

drop policy if exists "Members create own posts" on public.member_posts;
create policy "Members create own posts"
  on public.member_posts for insert to authenticated
  with check (author_id = (select auth.uid()));

drop policy if exists "Members edit own posts" on public.member_posts;
create policy "Members edit own posts"
  on public.member_posts for update to authenticated
  using (author_id = (select auth.uid()) or public.is_platform_admin())
  with check (author_id = (select auth.uid()) or public.is_platform_admin());

drop policy if exists "Members delete own posts" on public.member_posts;
create policy "Members delete own posts"
  on public.member_posts for delete to authenticated
  using (author_id = (select auth.uid()) or public.is_platform_admin());

-- 9. Content reports
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('member', 'member_post', 'org_post', 'event', 'organization')),
  target_id uuid not null,
  reason text not null check (char_length(trim(reason)) between 3 and 1000),
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  resolution_note text,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists content_reports_queue_idx
  on public.content_reports (status, created_at desc);

alter table public.content_reports enable row level security;

drop policy if exists "Reporters and admins view reports" on public.content_reports;
create policy "Reporters and admins view reports"
  on public.content_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_platform_admin());

drop policy if exists "Members submit content reports" on public.content_reports;
create policy "Members submit content reports"
  on public.content_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and status = 'open'
    and not exists (select 1 from public.platform_controls pc where pc.id = 1 and pc.maintenance_mode)
  );

-- 10. Database-level publishing & notification pauses + suspension enforcement
create or replace function public.enforce_publishing_controls()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ctrl public.platform_controls%rowtype;
  member_suspended boolean := false;
  org_suspended boolean := false;
begin
  if public.is_platform_admin() and tg_op = 'UPDATE' then
    return new;
  end if;

  select * into ctrl from public.platform_controls where id = 1;
  if coalesce(ctrl.maintenance_mode, false) then
    raise exception 'Platform is currently in maintenance read-only mode';
  end if;
  if coalesce(ctrl.publishing_paused, false) then
    raise exception 'Post and event publishing is temporarily paused by platform administrators';
  end if;

  select coalesce(is_suspended, false) into member_suspended from public.profiles where id = (select auth.uid());
  if member_suspended then
    raise exception 'Your account is currently suspended';
  end if;

  if tg_table_name in ('posts', 'events', 'player_announcements') then
    select coalesce(is_suspended, false) into org_suspended from public.organizations where id = new.organization_id;
    if org_suspended then
      raise exception 'This organization is currently suspended';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_posts_controls on public.posts;
create trigger enforce_posts_controls
  before insert or update on public.posts
  for each row execute procedure public.enforce_publishing_controls();

drop trigger if exists enforce_events_controls on public.events;
create trigger enforce_events_controls
  before insert or update on public.events
  for each row execute procedure public.enforce_publishing_controls();

drop trigger if exists enforce_roster_controls on public.player_announcements;
create trigger enforce_roster_controls
  before insert or update on public.player_announcements
  for each row execute procedure public.enforce_publishing_controls();

drop trigger if exists enforce_member_posts_controls on public.member_posts;
create trigger enforce_member_posts_controls
  before insert or update on public.member_posts
  for each row execute procedure public.enforce_publishing_controls();

-- Respect notifications_paused in event and player announcement notification triggers
create or replace function public.notify_followers_of_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  notify_key text;
  notify_title text;
  notify_body text;
  paused boolean := false;
begin
  if new.status not in ('published', 'rescheduled', 'cancelled') then return new; end if;
  select coalesce(notifications_paused, false) into paused from public.platform_controls where id = 1;
  if paused then return new; end if;
  if tg_op = 'UPDATE' then
    if new.status = old.status and new.title = old.title and new.starts_at = old.starts_at and new.ends_at = old.ends_at and new.location is not distinct from old.location and new.time_zone = old.time_zone then return new; end if;
  end if;

  notify_key := 'event:' || new.id::text || ':v' || new.version::text || ':' || new.status::text;
  notify_title := case when new.status = 'cancelled' then 'Event cancelled: ' || new.title
                       when new.status = 'rescheduled' then 'Event rescheduled: ' || new.title
                       else 'New event: ' || new.title end;
  notify_body := case when new.status = 'cancelled' then 'The organizer cancelled this event.'
                      else 'Starts ' || to_char(new.starts_at at time zone new.time_zone, 'Dy, DD Mon YYYY HH24:MI') || ' ' || new.time_zone end;

  insert into public.notifications (member_id, organization_id, event_id, kind, title, body, dedupe_key)
    select f.member_id, new.organization_id, new.id, 'event', notify_title, notify_body, notify_key
    from public.organization_follows f
    where f.organization_id = new.organization_id and f.member_id <> new.author_id
    on conflict (member_id, dedupe_key) do nothing;
  return new;
end;
$$;

create or replace function public.notify_followers_of_player_announcement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  player_name text;
  paused boolean := false;
begin
  if new.status <> 'published' then return new; end if;
  select coalesce(notifications_paused, false) into paused from public.platform_controls where id = 1;
  if paused then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status = 'published' then return new; end if;
  end if;
  select display_name into player_name from public.profiles where id = new.player_id;
  insert into public.notifications (member_id, organization_id, kind, title, body, dedupe_key)
    select f.member_id, new.organization_id, 'organization', 'New player: ' || coalesce(player_name, 'Community member'),
      coalesce(new.message, 'A new player has joined the organization.'), 'player-announcement:' || new.id::text
    from public.organization_follows f
    where f.organization_id = new.organization_id and f.member_id <> new.player_id
    on conflict (member_id, dedupe_key) do nothing;
  return new;
end;
$$;

-- 11. Platform Admin RPCs (all enforce is_platform_admin() and write admin_audit_logs)
create or replace function public.review_organization_request(target_request uuid, approve boolean, note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  request_row public.organization_requests%rowtype;
  resolved_org_id uuid;
  audit_reason text;
  paused boolean := false;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;

  select * into request_row from public.organization_requests where id = target_request for update;
  if request_row.id is null or request_row.status <> 'pending' then
    raise exception 'Pending organization request not found';
  end if;

  if request_row.request_kind = 'claim' and request_row.target_organization_id is not null then
    resolved_org_id := request_row.target_organization_id;
    if approve then
      update public.organizations
      set claim_status = 'verified',
          verified_at = now(),
          last_verified_at = now(),
          updated_at = now()
      where id = resolved_org_id;

      insert into public.organization_members (organization_id, member_id, role)
      values (resolved_org_id, request_row.requester_id, 'owner')
      on conflict (organization_id, member_id) do update set role = 'owner';

      update public.organization_requests
      set status = 'approved',
          organization_id = resolved_org_id,
          review_note = nullif(trim(note), ''),
          reviewed_at = now()
      where id = request_row.id;
    else
      update public.organization_requests
      set status = 'rejected',
          review_note = nullif(trim(note), ''),
          reviewed_at = now()
      where id = request_row.id;
    end if;
  else
    if approve then
      insert into public.organizations (
        name, slug, sport_or_game, organization_type, claim_status, description, location,
        website_url, source_url, last_verified_at, is_listed, verified_at
      )
      values (
        request_row.requested_name,
        request_row.requested_slug,
        request_row.sport_or_game,
        coalesce(request_row.organization_type, 'club'),
        'verified',
        request_row.description,
        request_row.location,
        request_row.requested_website_url,
        request_row.requested_website_url,
        now(),
        true,
        now()
      )
      returning id into resolved_org_id;

      insert into public.organization_members (organization_id, member_id, role)
      values (resolved_org_id, request_row.requester_id, 'owner')
      on conflict (organization_id, member_id) do nothing;

      update public.organization_requests
      set status = 'approved',
          organization_id = resolved_org_id,
          review_note = nullif(trim(note), ''),
          reviewed_at = now()
      where id = request_row.id;
    else
      update public.organization_requests
      set status = 'rejected',
          review_note = nullif(trim(note), ''),
          reviewed_at = now()
      where id = request_row.id;
    end if;
  end if;

  audit_reason := coalesce(
    nullif(trim(note), ''),
    case when approve then 'Approved organization ' || request_row.request_kind else 'Declined organization ' || request_row.request_kind end
  );

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason, metadata)
  values (
    (select auth.uid()),
    case when approve then 'organization_request.approved' else 'organization_request.declined' end,
    'organization_request',
    request_row.id::text,
    audit_reason,
    jsonb_build_object('kind', request_row.request_kind, 'organization_id', resolved_org_id)
  );

  select coalesce(notifications_paused, false) into paused from public.platform_controls where id = 1;
  if not paused then
    insert into public.notifications (member_id, organization_id, kind, title, body, dedupe_key)
    values (
      request_row.requester_id,
      resolved_org_id,
      'system',
      case when approve then 'Organization listing approved' else 'Organization request reviewed' end,
      case when approve then 'Your organization is live and verified. You can now manage its page and publish updates.'
           else coalesce(nullif(trim(note), ''), 'Your organization request was not approved.') end,
      'organization-request:' || request_row.id::text
    )
    on conflict (member_id, dedupe_key) do nothing;
  end if;

  return resolved_org_id;
end;
$$;
grant execute on function public.review_organization_request(uuid, boolean, text) to authenticated;

create or replace function public.set_platform_control(control_key text, enabled boolean, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_reason text := nullif(trim(reason), '');
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  if clean_reason is null or char_length(clean_reason) < 3 then
    raise exception 'An explicit audit reason (minimum 3 characters) is required';
  end if;

  if control_key = 'maintenance_mode' then
    update public.platform_controls set maintenance_mode = enabled, updated_by = (select auth.uid()), updated_at = now() where id = 1;
  elsif control_key = 'signups_paused' then
    update public.platform_controls set signups_paused = enabled, updated_by = (select auth.uid()), updated_at = now() where id = 1;
  elsif control_key = 'publishing_paused' then
    update public.platform_controls set publishing_paused = enabled, updated_by = (select auth.uid()), updated_at = now() where id = 1;
  elsif control_key = 'notifications_paused' then
    update public.platform_controls set notifications_paused = enabled, updated_by = (select auth.uid()), updated_at = now() where id = 1;
  else
    raise exception 'Unknown platform control key';
  end if;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason, metadata)
  values (
    (select auth.uid()),
    'platform_control.' || control_key,
    'platform_controls',
    '1',
    clean_reason,
    jsonb_build_object('enabled', enabled)
  );
end;
$$;
grant execute on function public.set_platform_control(text, boolean, text) to authenticated;

create or replace function public.set_organization_suspension(target_org uuid, suspend boolean, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_reason text := nullif(trim(reason), '');
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  if clean_reason is null or char_length(clean_reason) < 3 then
    raise exception 'An explicit reason (minimum 3 characters) is required';
  end if;

  update public.organizations
  set is_suspended = suspend,
      suspended_reason = case when suspend then clean_reason else null end,
      suspended_at = case when suspend then now() else null end,
      updated_at = now()
  where id = target_org;

  if not found then
    raise exception 'Organization not found';
  end if;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason)
  values (
    (select auth.uid()),
    case when suspend then 'organization.suspended' else 'organization.restored' end,
    'organization',
    target_org::text,
    clean_reason
  );
end;
$$;
grant execute on function public.set_organization_suspension(uuid, boolean, text) to authenticated;

create or replace function public.set_member_suspension(target_member uuid, suspend boolean, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_reason text := nullif(trim(reason), '');
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  if target_member = (select auth.uid()) then
    raise exception 'Administrators cannot suspend their own account';
  end if;
  if clean_reason is null or char_length(clean_reason) < 3 then
    raise exception 'An explicit reason (minimum 3 characters) is required';
  end if;

  update public.profiles
  set is_suspended = suspend,
      suspended_reason = case when suspend then clean_reason else null end,
      suspended_at = case when suspend then now() else null end,
      updated_at = now()
  where id = target_member;

  if not found then
    raise exception 'Member profile not found';
  end if;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason)
  values (
    (select auth.uid()),
    case when suspend then 'member.suspended' else 'member.restored' end,
    'profile',
    target_member::text,
    clean_reason
  );
end;
$$;
grant execute on function public.set_member_suspension(uuid, boolean, text) to authenticated;

create or replace function public.resolve_content_report(target_report uuid, decision text, note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  report_row public.content_reports%rowtype;
  clean_note text := nullif(trim(note), '');
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  if decision not in ('dismissed', 'actioned') then
    raise exception 'Invalid report resolution decision';
  end if;
  if clean_note is null or char_length(clean_note) < 3 then
    raise exception 'A review reason (minimum 3 characters) is required';
  end if;

  select * into report_row from public.content_reports where id = target_report for update;
  if report_row.id is null or report_row.status <> 'open' then
    raise exception 'Open content report not found';
  end if;

  if decision = 'actioned' then
    if report_row.target_type = 'member_post' then
      update public.member_posts set status = 'archived', updated_at = now() where id = report_row.target_id;
    elsif report_row.target_type = 'org_post' then
      update public.posts set status = 'archived', updated_at = now() where id = report_row.target_id;
    elsif report_row.target_type = 'event' then
      update public.events set status = 'cancelled', updated_at = now() where id = report_row.target_id;
    elsif report_row.target_type = 'organization' then
      update public.organizations set is_suspended = true, suspended_reason = clean_note, suspended_at = now() where id = report_row.target_id;
    elsif report_row.target_type = 'member' then
      if report_row.target_id <> (select auth.uid()) then
        update public.profiles set is_suspended = true, suspended_reason = clean_note, suspended_at = now() where id = report_row.target_id;
      end if;
    end if;
  end if;

  update public.content_reports
  set status = decision,
      resolution_note = clean_note,
      resolved_by = (select auth.uid()),
      resolved_at = now()
  where id = report_row.id;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason, metadata)
  values (
    (select auth.uid()),
    'content_report.' || decision,
    report_row.target_type,
    report_row.target_id::text,
    clean_note,
    jsonb_build_object('report_id', report_row.id)
  );
end;
$$;
grant execute on function public.resolve_content_report(uuid, text, text) to authenticated;

create or replace function public.review_athlete_claim(target_claim uuid, approve boolean, note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  claim_row public.athlete_claim_requests%rowtype;
  clean_note text := coalesce(nullif(trim(note), ''), case when approve then 'Approved athlete profile claim' else 'Declined athlete profile claim' end);
  paused boolean := false;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;

  select * into claim_row from public.athlete_claim_requests where id = target_claim for update;
  if claim_row.id is null or claim_row.status <> 'pending' then
    raise exception 'Pending athlete claim not found';
  end if;

  if approve then
    update public.public_athlete_listings
    set claim_status = 'claimed',
        claimed_by = claim_row.requester_id,
        last_verified_at = now()
    where id = claim_row.athlete_listing_id;

    update public.athlete_claim_requests
    set status = 'approved',
        review_note = clean_note,
        reviewed_by = (select auth.uid()),
        reviewed_at = now()
    where id = claim_row.id;
  else
    update public.athlete_claim_requests
    set status = 'rejected',
        review_note = clean_note,
        reviewed_by = (select auth.uid()),
        reviewed_at = now()
    where id = claim_row.id;
  end if;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason, metadata)
  values (
    (select auth.uid()),
    case when approve then 'athlete_claim.approved' else 'athlete_claim.declined' end,
    'athlete_claim_request',
    claim_row.id::text,
    clean_note,
    jsonb_build_object('athlete_listing_id', claim_row.athlete_listing_id)
  );

  select coalesce(notifications_paused, false) into paused from public.platform_controls where id = 1;
  if not paused then
    insert into public.notifications (member_id, kind, title, body, dedupe_key)
    values (
      claim_row.requester_id,
      'system',
      case when approve then 'Athlete profile claim approved' else 'Athlete profile claim reviewed' end,
      clean_note,
      'athlete-claim:' || claim_row.id::text
    )
    on conflict (member_id, dedupe_key) do nothing;
  end if;
end;
$$;
grant execute on function public.review_athlete_claim(uuid, boolean, text) to authenticated;
