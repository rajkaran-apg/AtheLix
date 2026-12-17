import type { Metadata } from 'next';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import {
  OrganizationDirectoryClient,
  type DirectoryMember,
  type DirectoryOrg,
  type UnclaimedAthleteListing,
} from '@/components/OrganizationDirectoryClient';
import { getShellContext } from '@/lib/app-shell';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Explore',
};

export const dynamic = 'force-dynamic';

type ExploreBundle = {
  organizations: DirectoryOrg[] | null;
  followed_ids: string[] | null;
  members: DirectoryMember[] | null;
  athletes: UnclaimedAthleteListing[] | null;
};

export default async function OrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; tab?: string; claimed?: string; requested?: string }>;
}) {
  const [params, preClient] = await Promise.all([searchParams, createClient()]);
  const [{ supabase, shell }, bundleRes] = await Promise.all([
    getShellContext({ requireOnboarded: true }),
    preClient
      ? preClient.rpc('get_explore_directory')
      : Promise.resolve({ data: null, error: { message: 'Missing client' } }),
  ]);

  let organizations: DirectoryOrg[] = [];
  let followedIds: string[] = [];
  let members: DirectoryMember[] = [];
  let athleteListings: UnclaimedAthleteListing[] = [];

  if (!bundleRes.error && bundleRes.data) {
    const bundle = bundleRes.data as ExploreBundle;
    organizations = bundle.organizations ?? [];
    followedIds = bundle.followed_ids ?? [];
    members = bundle.members ?? [];
    athleteListings = bundle.athletes ?? [];
  } else {
    const [orgsRes, followsRes, profilesRes, blocksRes, connectionsRes, athletesRes] = await Promise.all([
      supabase
        .from('organizations')
        .select('id,name,sport_or_game,organization_type,claim_status,description,location,website_url,source_url,last_verified_at')
        .eq('is_listed', true)
        .eq('is_suspended', false)
        .order('name'),
      supabase.from('organization_follows').select('organization_id').eq('member_id', shell.user.id),
      supabase
        .from('profiles')
        .select('id,display_name,discipline,role,location,bio,allow_networking_requests')
        .eq('onboarding_completed', true)
        .eq('is_discoverable', true)
        .eq('is_suspended', false)
        .neq('id', shell.user.id)
        .order('display_name')
        .limit(100),
      supabase
        .from('member_blocks')
        .select('blocker_id,blocked_id')
        .or(`blocker_id.eq.${shell.user.id},blocked_id.eq.${shell.user.id}`),
      supabase
        .from('member_connections')
        .select('id,requester_id,recipient_id,status')
        .or(`requester_id.eq.${shell.user.id},recipient_id.eq.${shell.user.id}`)
        .in('status', ['pending', 'accepted']),
      supabase
        .from('public_athlete_listings')
        .select('id,display_name,sport_or_game,role_summary,affiliation,location,summary,source_url,last_verified_at')
        .eq('claim_status', 'unclaimed')
        .order('display_name'),
    ]);

    if (orgsRes.error) {
      const fallbackOrgs = await supabase
        .from('organizations')
        .select('id,name,sport_or_game,description,location')
        .eq('is_listed', true)
        .order('name');
      organizations = (fallbackOrgs.data || []).map((o) => ({
        ...o,
        organization_type: 'club' as const,
        claim_status: 'verified' as const,
        website_url: null,
        source_url: null,
        last_verified_at: null,
      }));
    } else {
      organizations = (orgsRes.data || []) as DirectoryOrg[];
    }

    followedIds = (followsRes.data || []).map((f) => f.organization_id);

    const blockedIds = new Set<string>();
    (blocksRes.data || []).forEach((b) => {
      blockedIds.add(b.blocker_id === shell.user.id ? b.blocked_id : b.blocker_id);
    });

    const connectionByOtherId = new Map<string, { id: string; status: 'pending_outgoing' | 'pending_incoming' | 'accepted' }>();
    (connectionsRes.data || []).forEach((c) => {
      const otherId = c.requester_id === shell.user.id ? c.recipient_id : c.requester_id;
      const status =
        c.status === 'accepted'
          ? 'accepted'
          : c.requester_id === shell.user.id
            ? 'pending_outgoing'
            : 'pending_incoming';
      connectionByOtherId.set(otherId, { id: c.id, status });
    });

    members = (profilesRes.error ? [] : profilesRes.data || [])
      .filter((p) => !blockedIds.has(p.id) && p.display_name)
      .map((p) => {
        const conn = connectionByOtherId.get(p.id);
        return {
          id: p.id,
          display_name: p.display_name as string,
          discipline: p.discipline,
          role: p.role,
          location: p.location,
          bio: p.bio,
          allow_networking_requests: p.allow_networking_requests ?? true,
          connectionStatus: conn?.status ?? 'none',
          connectionId: conn?.id,
        };
      });

    athleteListings = (athletesRes.error ? [] : athletesRes.data || []) as UnclaimedAthleteListing[];
  }

  const initialTab = params.tab === 'people' ? 'people' : 'orgs';

  return (
    <AppShell shell={shell} active="discover" mobileTitle="Explore">
      {params.error && <FeedbackBanner variant="error" title="Action failed" message={params.error} />}
      {params.claimed === 'pending' && (
        <FeedbackBanner
          variant="success"
          title="Organization claim submitted"
          message="Your claim request is now in the moderator review queue. You will be notified when it is reviewed."
        />
      )}
      {params.claimed === 'athlete' && (
        <FeedbackBanner
          variant="success"
          title="Profile claim submitted"
          message="Your athlete profile claim request has been submitted for moderator verification."
        />
      )}
      {params.requested === 'sent' && (
        <FeedbackBanner variant="success" message="Networking connection request sent." />
      )}
      <OrganizationDirectoryClient
        organizations={organizations}
        followedIds={followedIds}
        members={members}
        athleteListings={athleteListings}
        initialTab={initialTab}
      />
    </AppShell>
  );
}
