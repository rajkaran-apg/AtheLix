create extension if not exists pgcrypto;

create type public.organization_role as enum ('owner', 'admin', 'editor');
create type public.post_status as enum ('draft', 'published', 'archived');
create type public.event_status as enum ('draft', 'published', 'rescheduled', 'cancelled', 'completed');
create type public.notification_kind as enum ('event', 'organization', 'system');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 2 and 60),
  discipline text,
  role text,
  location text,
  bio text check (bio is null or char_length(bio) <= 300),
  avatar_path text,
  onboarding_completed boolean not null default false,
  email_event_alerts boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint completed_profile_has_core_fields check (
    not onboarding_completed or (nullif(trim(display_name), '') is not null and nullif(trim(discipline), '') is not null and nullif(trim(role), '') is not null)
  )
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique,
  sport_or_game text not null,
  description text check (description is null or char_length(description) <= 1000),
  location text,
  logo_path text,
  is_listed boolean not null default false,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.organization_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  requested_name text not null check (char_length(requested_name) between 2 and 120),
  requested_slug text not null check (requested_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sport_or_game text not null,
  description text check (description is null or char_length(description) <= 1000),
  location text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text,
  organization_id uuid references public.organizations(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_pending_org_name_per_requester on public.organization_requests (requester_id, lower(requested_name)) where status = 'pending';
create index organization_requests_review_queue on public.organization_requests (created_at, id) where status = 'pending';

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  role public.organization_role not null default 'editor',
  created_at timestamptz not null default now(),
  primary key (organization_id, member_id)
);

create table public.organization_follows (
  member_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, organization_id)
);
create index organization_follows_by_org on public.organization_follows (organization_id, member_id);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(body) between 1 and 5000),
  status public.post_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_feed_cursor on public.posts (organization_id, created_at desc, id desc) where status = 'published';

create table public.events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(title) between 2 and 160),
  description text check (description is null or char_length(description) <= 5000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  time_zone text not null default 'UTC',
  location text,
  status public.event_status not null default 'draft',
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_time_order check (ends_at > starts_at)
);
create index events_org_schedule on public.events (organization_id, starts_at, id) where status in ('published', 'rescheduled');

create table public.announcement_consents (
  player_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  consented_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (player_id, organization_id)
);

create table public.player_announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete restrict,
  author_id uuid not null references auth.users(id) on delete restrict,
  message text check (message is null or char_length(message) <= 1000),
  status public.post_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index player_announcements_feed on public.player_announcements (organization_id, created_at desc, id desc) where status = 'published';

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  kind public.notification_kind not null,
  title text not null,
  body text not null,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (member_id, dedupe_key)
);
create index notifications_member_unread on public.notifications (member_id, created_at desc) where read_at is null;
create index notifications_member_cursor on public.notifications (member_id, created_at desc, id desc);

create or replace function public.create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;
create trigger auth_user_profile after insert on auth.users for each row execute procedure public.create_profile_for_new_user();

create or replace function public.is_org_editor(target_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = target_org and member_id = (select auth.uid())
      and role in ('owner'::public.organization_role, 'admin'::public.organization_role, 'editor'::public.organization_role)
  );
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

create or replace function public.review_organization_request(target_request uuid, approve boolean, note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare request_row public.organization_requests%rowtype; new_org_id uuid;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
  select * into request_row from public.organization_requests where id = target_request for update;
  if request_row.id is null or request_row.status <> 'pending' then raise exception 'Pending organization request not found'; end if;
  if approve then
    insert into public.organizations (name, slug, sport_or_game, description, location, is_listed, verified_at)
    values (request_row.requested_name, request_row.requested_slug, request_row.sport_or_game, request_row.description, request_row.location, true, now())
    returning id into new_org_id;
    insert into public.organization_members (organization_id, member_id, role) values (new_org_id, request_row.requester_id, 'owner');
    update public.organization_requests set status = 'approved', organization_id = new_org_id, review_note = nullif(trim(note), ''), reviewed_at = now() where id = request_row.id;
  else
    update public.organization_requests set status = 'rejected', review_note = nullif(trim(note), ''), reviewed_at = now() where id = request_row.id;
  end if;
  insert into public.notifications (member_id, organization_id, kind, title, body, dedupe_key)
  values (request_row.requester_id, new_org_id, 'system',
    case when approve then 'Organization listing approved' else 'Organization request reviewed' end,
    case when approve then 'Your organization is live. You can now manage its page and publish updates.' else coalesce(nullif(trim(note), ''), 'Your organization request was not approved.') end,
    'organization-request:' || request_row.id::text)
  on conflict (member_id, dedupe_key) do nothing;
  return new_org_id;
end;
$$;
grant execute on function public.review_organization_request(uuid, boolean, text) to authenticated;

create or replace function public.notify_followers_of_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  notify_key text;
  notify_title text;
  notify_body text;
begin
  if new.status not in ('published', 'rescheduled', 'cancelled') then return new; end if;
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
create or replace function public.bump_event_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at
    or new.location is distinct from old.location
    or new.time_zone is distinct from old.time_zone
    or new.status is distinct from old.status then
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create or replace function public.validate_player_announcement_consent()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and not exists (
    select 1 from public.announcement_consents c
    where c.player_id = new.player_id and c.organization_id = new.organization_id and c.revoked_at is null
  ) then
    raise exception 'Active player consent is required before publishing a roster announcement';
  end if;
  return new;
end;
$$;
create trigger validate_roster_announcement_consent before insert or update on public.player_announcements for each row execute procedure public.validate_player_announcement_consent();

create or replace function public.notify_followers_of_player_announcement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare player_name text;
begin
  if new.status <> 'published' then return new; end if;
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
create trigger player_announcement_follower_notifications after insert or update on public.player_announcements for each row execute procedure public.notify_followers_of_player_announcement();
create trigger event_version_bump before update on public.events for each row execute procedure public.bump_event_version();
create trigger event_follower_notifications after insert or update on public.events for each row execute procedure public.notify_followers_of_event();

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.platform_admins enable row level security;
alter table public.organization_requests enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_follows enable row level security;
alter table public.posts enable row level security;
alter table public.events enable row level security;
alter table public.announcement_consents enable row level security;
alter table public.player_announcements enable row level security;
alter table public.notifications enable row level security;

create policy "Members view listed organizations" on public.organizations for select to authenticated using (is_listed or public.is_org_editor(id));
create policy "Organization admins update organization" on public.organizations for update to authenticated using (public.is_org_editor(id)) with check (public.is_org_editor(id));
create policy "Requesters view their organization requests" on public.organization_requests for select to authenticated using (requester_id = (select auth.uid()) or public.is_platform_admin());
create policy "Members submit organization requests" on public.organization_requests for insert to authenticated with check (requester_id = (select auth.uid()) and status = 'pending');
create policy "Platform admins review organization requests" on public.organization_requests for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy "Members view organization staff" on public.organization_members for select to authenticated using (public.is_org_editor(organization_id) or member_id = (select auth.uid()));
create policy "Organization admins manage staff" on public.organization_members for all to authenticated using (public.is_org_editor(organization_id)) with check (public.is_org_editor(organization_id));

create policy "Members manage own follows" on public.organization_follows for all to authenticated using (member_id = (select auth.uid())) with check (member_id = (select auth.uid()) and exists (select 1 from public.organizations o where o.id = organization_id and o.is_listed));

create policy "Members view published posts" on public.posts for select to authenticated using (status = 'published' or public.is_org_editor(organization_id));
create policy "Org staff publish posts" on public.posts for insert to authenticated with check (author_id = (select auth.uid()) and public.is_org_editor(organization_id));
create policy "Org staff edit posts" on public.posts for update to authenticated using (public.is_org_editor(organization_id)) with check (public.is_org_editor(organization_id));

create policy "Members view published events" on public.events for select to authenticated using (status in ('published', 'rescheduled', 'cancelled') or public.is_org_editor(organization_id));
create policy "Org staff create events" on public.events for insert to authenticated with check (author_id = (select auth.uid()) and public.is_org_editor(organization_id));
create policy "Org staff edit events" on public.events for update to authenticated using (public.is_org_editor(organization_id)) with check (public.is_org_editor(organization_id));

create policy "Members manage own announcement consent" on public.announcement_consents for all to authenticated using (player_id = (select auth.uid())) with check (player_id = (select auth.uid()));
create policy "Organization staff view active player consents" on public.announcement_consents for select to authenticated using (public.is_org_editor(organization_id) and revoked_at is null);
create policy "Members view consented player announcements" on public.player_announcements for select to authenticated using (
  (status = 'published' and exists (select 1 from public.announcement_consents c where c.player_id = player_announcements.player_id and c.organization_id = player_announcements.organization_id and c.revoked_at is null))
  or public.is_org_editor(organization_id)
);
create policy "Org staff publish player announcements" on public.player_announcements for insert to authenticated with check (author_id = (select auth.uid()) and public.is_org_editor(organization_id));
create policy "Org staff edit player announcements" on public.player_announcements for update to authenticated using (public.is_org_editor(organization_id)) with check (public.is_org_editor(organization_id));

create policy "Members view own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "Members discover completed profiles" on public.profiles for select to authenticated using (onboarding_completed);
create policy "Members create own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "Members update own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Members view own notifications" on public.notifications for select to authenticated using (member_id = (select auth.uid()));
create policy "Members mark own notifications read" on public.notifications for update to authenticated using (member_id = (select auth.uid())) with check (member_id = (select auth.uid()));
