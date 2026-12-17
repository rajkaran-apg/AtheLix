import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  DEFAULT_PLATFORM_CONTROLS,
  getPlatformControls,
  type PlatformControls,
} from '@/lib/platform-controls';

export type ShellContext = {
  user: { id: string; email?: string | null };
  profile: {
    display_name: string | null;
    discipline: string | null;
    role: string | null;
    location: string | null;
    bio: string | null;
    avatar_path: string | null;
    onboarding_completed: boolean;
    email_event_alerts: boolean;
    is_discoverable: boolean;
    allow_networking_requests: boolean;
    is_suspended: boolean;
    suspended_reason: string | null;
  };
  unreadCount: number;
  pendingConnectionsCount: number;
  managedOrgs: { id: string; name: string; role: string }[];
  isAdmin: boolean;
  isMainAdmin: boolean;
  controls: PlatformControls;
};

type BootstrapPayload = {
  profile: Record<string, unknown> | null;
  unread_count: number | null;
  pending_connections_count: number | null;
  managed_orgs: { id: string; name: string; role: string }[] | null;
  is_admin: boolean | null;
  is_main_admin: boolean | null;
  controls: Partial<PlatformControls> | null;
};

function mapProfile(profileData: Record<string, unknown> | null) {
  return {
    display_name: (profileData?.display_name as string | null) ?? null,
    discipline: (profileData?.discipline as string | null) ?? null,
    role: (profileData?.role as string | null) ?? null,
    location: (profileData?.location as string | null) ?? null,
    bio: (profileData?.bio as string | null) ?? null,
    avatar_path: (profileData?.avatar_path as string | null) ?? null,
    onboarding_completed: Boolean(profileData?.onboarding_completed),
    email_event_alerts: (profileData?.email_event_alerts as boolean | undefined) ?? true,
    is_discoverable: (profileData?.is_discoverable as boolean | undefined) ?? true,
    allow_networking_requests: (profileData?.allow_networking_requests as boolean | undefined) ?? true,
    is_suspended: Boolean(profileData?.is_suspended),
    suspended_reason: (profileData?.suspended_reason as string | null) ?? null,
  };
}

const loadBaseShellContext = cache(async () => {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');

  // Verify JWT claims and load consolidated bootstrap payload in a single parallel batch
  const [claimsRes, bootstrapRes] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc('get_shell_bootstrap'),
  ]);

  let userId = (claimsRes.data?.claims?.sub as string | undefined) ?? null;
  let userEmail = (claimsRes.data?.claims?.email as string | undefined) ?? null;

  if (!userId) {
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) redirect('/login');
    userId = userRes.user.id;
    userEmail = userRes.user.email ?? null;
  }

  if (!bootstrapRes.error && bootstrapRes.data) {
    const payload = bootstrapRes.data as BootstrapPayload;
    const rawControls = payload.controls;
    const controls: PlatformControls = rawControls
      ? {
          maintenance_mode: Boolean(rawControls.maintenance_mode),
          signups_paused: Boolean(rawControls.signups_paused),
          publishing_paused: Boolean(rawControls.publishing_paused),
          notifications_paused: Boolean(rawControls.notifications_paused),
          maintenance_message: rawControls.maintenance_message ?? null,
          updated_at: rawControls.updated_at ?? null,
        }
      : DEFAULT_PLATFORM_CONTROLS;

    const shell: ShellContext = {
      user: { id: userId, email: userEmail },
      profile: mapProfile(payload.profile ?? null),
      unreadCount: payload.unread_count ?? 0,
      pendingConnectionsCount: payload.pending_connections_count ?? 0,
      managedOrgs: Array.isArray(payload.managed_orgs) ? payload.managed_orgs : [],
      isAdmin: Boolean(payload.is_admin),
      isMainAdmin: Boolean(payload.is_main_admin),
      controls,
    };

    return { supabase, shell };
  }

  // Fallback path when migration 0004 (get_shell_bootstrap) has not been applied yet
  const [profileRes, unreadRes, membershipsRes, adminRes, mainAdminRes, pendingConnRes, controls] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'display_name,discipline,role,location,bio,avatar_path,onboarding_completed,email_event_alerts,is_discoverable,allow_networking_requests,is_suspended,suspended_reason',
      )
      .eq('id', userId)
      .maybeSingle(),
    supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('member_id', userId)
      .is('read_at', null),
    supabase
      .from('organization_members')
      .select('organization_id,role,organizations(id,name)')
      .eq('member_id', userId)
      .order('created_at', { ascending: true }),
    supabase.rpc('is_platform_admin'),
    supabase.rpc('is_main_admin'),
    supabase
      .from('member_connections')
      .select('*', { count: 'exact', head: true })
      .eq('recipient_id', userId)
      .eq('status', 'pending'),
    getPlatformControls(supabase),
  ]);

  let profileData = profileRes.data as Record<string, unknown> | null;
  if (profileRes.error) {
    const fallbackProfile = await supabase
      .from('profiles')
      .select('display_name,discipline,role,location,bio,onboarding_completed,email_event_alerts')
      .eq('id', userId)
      .maybeSingle();
    profileData = fallbackProfile.data as Record<string, unknown> | null;
  }

  const managedOrgs = (membershipsRes.data || [])
    .map((m) => {
      const org = m.organizations as unknown as { id: string; name: string } | null;
      return org ? { id: org.id, name: org.name, role: m.role } : null;
    })
    .filter((item): item is { id: string; name: string; role: string } => Boolean(item));

  const shell: ShellContext = {
    user: { id: userId, email: userEmail },
    profile: mapProfile(profileData),
    unreadCount: unreadRes.count ?? 0,
    pendingConnectionsCount: pendingConnRes.error ? 0 : (pendingConnRes.count ?? 0),
    managedOrgs,
    isAdmin: Boolean(adminRes.data),
    isMainAdmin: mainAdminRes.error ? Boolean(adminRes.data) : Boolean(mainAdminRes.data),
    controls,
  };

  return { supabase, shell };
});

export async function getShellContext(options?: { requireOnboarded?: boolean }): Promise<{
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>;
  shell: ShellContext;
}> {
  const result = await loadBaseShellContext();
  if (options?.requireOnboarded !== false && !result.shell.profile.onboarding_completed) {
    redirect('/onboarding');
  }
  return result;
}
