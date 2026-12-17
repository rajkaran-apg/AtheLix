-- Phase 3: Main Administrator hierarchy, delegated moderator controls, and admin role protections.

-- 1. Add hierarchical role and delegator tracking to platform_admins
alter table public.platform_admins
  add column if not exists role text not null default 'moderator' check (role in ('main_admin', 'moderator')),
  add column if not exists granted_by uuid references auth.users(id) on delete set null;

-- Preserve single initial admin cleanly: if no main_admin exists yet, promote the earliest platform_admins entry.
do $$
begin
  if not exists (select 1 from public.platform_admins where role = 'main_admin') then
    update public.platform_admins
    set role = 'main_admin'
    where user_id = (
      select user_id from public.platform_admins order by created_at asc, user_id asc limit 1
    );
  end if;
end $$;

-- Enforce at most ONE main_admin at the database level forever.
create unique index if not exists one_main_admin_only
  on public.platform_admins ((true))
  where role = 'main_admin';

-- Allow active platform admins to read the admin roster; client INSERT/UPDATE/DELETE remains blocked by RLS.
drop policy if exists "Platform admins view admin roster" on public.platform_admins;
create policy "Platform admins view admin roster"
  on public.platform_admins for select to authenticated
  using (public.is_platform_admin());

-- 2. Role check helpers
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.platform_admins pa
    left join public.profiles p on p.id = pa.user_id
    where pa.user_id = (select auth.uid())
      and not coalesce(p.is_suspended, false)
  );
$$;

create or replace function public.is_main_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.platform_admins pa
    left join public.profiles p on p.id = pa.user_id
    where pa.user_id = (select auth.uid())
      and pa.role = 'main_admin'
      and not coalesce(p.is_suspended, false)
  );
$$;
grant execute on function public.is_main_admin() to authenticated;

-- 3. Lock global platform kill switches to Main Administrator only
create or replace function public.set_platform_control(control_key text, enabled boolean, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_reason text := nullif(trim(reason), '');
begin
  if not public.is_main_admin() then
    raise exception 'Main administrator access is required to change global platform controls';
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

-- 4. Protect Main Admin & active moderators from suspension by delegated moderators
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
  if exists (select 1 from public.platform_admins pa where pa.user_id = target_member) then
    raise exception 'Platform administrators cannot be suspended; Main Administrator must revoke their moderator role first';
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
      if exists (select 1 from public.platform_admins pa where pa.user_id = report_row.target_id) then
        raise exception 'Platform administrators cannot be suspended via content reports; escalate to the Main Administrator';
      end if;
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

-- 5. Main Administrator delegation RPCs (grant / revoke moderator role only)
create or replace function public.grant_platform_moderator(target_member uuid, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_reason text := nullif(trim(reason), '');
  member_row public.profiles%rowtype;
  paused boolean := false;
begin
  if not public.is_main_admin() then
    raise exception 'Only the Main Administrator can appoint delegated moderators';
  end if;
  if clean_reason is null or char_length(clean_reason) < 3 then
    raise exception 'An explicit audit reason (minimum 3 characters) is required';
  end if;
  if target_member = (select auth.uid()) then
    raise exception 'The Main Administrator already holds full privileges';
  end if;

  select * into member_row from public.profiles where id = target_member;
  if member_row.id is null or not member_row.onboarding_completed then
    raise exception 'Member must complete onboarding before receiving moderator access';
  end if;
  if coalesce(member_row.is_suspended, false) then
    raise exception 'Suspended accounts cannot be appointed as moderators';
  end if;

  if exists (select 1 from public.platform_admins where user_id = target_member and role = 'main_admin') then
    raise exception 'Cannot alter the Main Administrator role';
  end if;

  insert into public.platform_admins (user_id, role, granted_by)
  values (target_member, 'moderator', (select auth.uid()))
  on conflict (user_id) do nothing;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason, metadata)
  values (
    (select auth.uid()),
    'platform_admin.granted',
    'profile',
    target_member::text,
    clean_reason,
    jsonb_build_object('role', 'moderator')
  );

  select coalesce(notifications_paused, false) into paused from public.platform_controls where id = 1;
  if not paused then
    insert into public.notifications (member_id, kind, title, body, dedupe_key)
    values (
      target_member,
      'system',
      'Moderator access granted',
      'The Main Administrator granted you delegated AtheLix moderator access.',
      'admin-grant:' || target_member::text || ':' || extract(epoch from now())::bigint::text
    )
    on conflict (member_id, dedupe_key) do nothing;
  end if;
end;
$$;
grant execute on function public.grant_platform_moderator(uuid, text) to authenticated;

create or replace function public.revoke_platform_moderator(target_member uuid, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_reason text := nullif(trim(reason), '');
  target_role text;
begin
  if not public.is_main_admin() then
    raise exception 'Only the Main Administrator can revoke delegated moderators';
  end if;
  if clean_reason is null or char_length(clean_reason) < 3 then
    raise exception 'An explicit audit reason (minimum 3 characters) is required';
  end if;
  if target_member = (select auth.uid()) then
    raise exception 'The Main Administrator cannot revoke themselves from the app';
  end if;

  select role into target_role from public.platform_admins where user_id = target_member;
  if target_role is null then
    raise exception 'Member is not currently a platform moderator';
  end if;
  if target_role = 'main_admin' then
    raise exception 'Cannot revoke the Main Administrator role';
  end if;

  delete from public.platform_admins where user_id = target_member and role = 'moderator';

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, reason, metadata)
  values (
    (select auth.uid()),
    'platform_admin.revoked',
    'profile',
    target_member::text,
    clean_reason,
    jsonb_build_object('previous_role', 'moderator')
  );
end;
$$;
grant execute on function public.revoke_platform_moderator(uuid, text) to authenticated;
