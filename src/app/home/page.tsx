import type { Metadata } from 'next';
import Link from 'next/link';
import {
  parseCursor,
  sliceCursorPage,
} from '@algorithms/cursor-pagination';
import { mergeChronologicalStreams } from '@algorithms/feed-merge-sort';
import { indexByKey, uniqueDefined } from '@algorithms/hash-lookup';
import {
  classifyMemberEdges,
  type ConnectionEdge,
} from '@algorithms/social-graph';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  MapPin,
  Plus,
  RefreshCw,
  Shield,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { MemberAvatar } from '@/components/MemberAvatar';
import { MemberPostComposer } from '@/components/MemberPostComposer';
import { ClaimBadge, type ClaimStatus, type OrgType } from '@/components/OrganizationDirectoryClient';
import { PostAttachmentsGallery } from '@/components/PostAttachmentsGallery';
import { SubmitButton } from '@/components/SubmitButton';
import { getShellContext } from '@/lib/app-shell';
import {
  createSignedAttachmentMap,
  normalizeAttachments,
  resolvePostAttachments,
  type PostAttachment,
} from '@/lib/attachments';
import { createClient } from '@/lib/supabase/server';
import { sendConnectionRequest } from '@/app/network/actions';
import { followOrganization, unfollowOrganization } from './actions';

export const metadata: Metadata = {
  title: 'Home',
};

export const dynamic = 'force-dynamic';

const PAGE_LIMIT = 20;

type Org = {
  id: string;
  name: string;
  sport_or_game: string;
  organization_type: OrgType;
  claim_status: ClaimStatus;
  description: string | null;
  location: string | null;
};

type OrgRef = {
  id: string;
  name: string;
  sport_or_game: string;
  organization_type?: OrgType;
  claim_status?: ClaimStatus;
} | null;

type PostRow = {
  id: string;
  organization_id: string;
  body: string;
  attachments: PostAttachment[];
  created_at: string;
  organizations: OrgRef;
};

type EventRow = {
  id: string;
  organization_id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  time_zone: string;
  status: string;
  updated_at: string;
  location: string | null;
  organizations: OrgRef;
};

type PlayerRow = {
  id: string;
  organization_id: string;
  player_id: string;
  message: string | null;
  created_at: string;
  organizations: OrgRef;
};

type MemberPostRow = {
  id: string;
  author_id: string;
  body: string;
  attachments: PostAttachment[];
  audience: string;
  created_at: string;
};

type MemberSuggestion = {
  id: string;
  display_name: string;
  role: string | null;
  discipline: string | null;
  allow_networking_requests: boolean;
  isPending: boolean;
};

type HomeBundleFeedItem = {
  kind: 'post' | 'player' | 'event' | 'member_post';
  id: string;
  time: string;
  organization_id: string | null;
  body: string | null;
  attachments: PostAttachment[] | null;
  title: string | null;
  description: string | null;
  starts_at: string | null;
  ends_at: string | null;
  time_zone: string | null;
  status: string | null;
  location: string | null;
  player_id: string | null;
  message: string | null;
  author_id: string | null;
  audience: string | null;
  organizations: OrgRef;
  profile: {
    id: string;
    display_name: string | null;
    discipline: string | null;
    role: string | null;
    avatar_path?: string | null;
  } | null;
};

type HomeFeedBundle = {
  followed_ids: string[] | null;
  connected_count: number | null;
  pending_outgoing_ids: string[] | null;
  organizations: Org[] | null;
  member_suggestions: {
    id: string;
    display_name: string;
    role: string | null;
    discipline: string | null;
    allow_networking_requests: boolean;
  }[] | null;
  feed_items: HomeBundleFeedItem[] | null;
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; posted?: string; requested?: string; cursor?: string }>;
}) {
  const [params, preClient] = await Promise.all([searchParams, createClient()]);
  const cursor = parseCursor(params.cursor ?? null);

  // Run shell bootstrap and consolidated home feed RPC in parallel (1 single network round trip!)
  const [{ supabase, shell }, bundleRes] = await Promise.all([
    getShellContext({ requireOnboarded: true }),
    preClient
      ? preClient.rpc('get_home_feed_bundle', {
          cursor_at: cursor?.at ?? null,
          cursor_id: cursor?.id ?? null,
          page_limit: PAGE_LIMIT,
        })
      : Promise.resolve({ data: null, error: { message: 'Missing client' } }),
  ]);

  let followedIds: string[] = [];
  let connectedCount = 0;
  let organizations: Org[] = [];
  let memberSuggestions: MemberSuggestion[] = [];
  let pageItems: (
    | { kind: 'post'; id: string; time: string; item: PostRow }
    | {
        kind: 'player';
        id: string;
        time: string;
        item: PlayerRow;
        player: { id: string; display_name: string | null; discipline: string | null; role: string | null; avatar_path?: string | null } | undefined;
      }
    | { kind: 'event'; id: string; time: string; item: EventRow }
    | {
        kind: 'member_post';
        id: string;
        time: string;
        item: MemberPostRow;
        author: { id: string; display_name: string | null; discipline: string | null; role: string | null; avatar_path?: string | null } | undefined;
      }
  )[] = [];
  let nextCursor: string | null = null;

  if (!bundleRes.error && bundleRes.data) {
    const bundle = bundleRes.data as HomeFeedBundle;
    followedIds = bundle.followed_ids ?? [];
    connectedCount = bundle.connected_count ?? 0;
    organizations = bundle.organizations ?? [];
    const pendingOutgoingSet = new Set(bundle.pending_outgoing_ids ?? []);

    memberSuggestions = (bundle.member_suggestions ?? []).map((m) => ({
      id: m.id,
      display_name: m.display_name,
      role: m.role,
      discipline: m.discipline,
      allow_networking_requests: m.allow_networking_requests ?? true,
      isPending: pendingOutgoingSet.has(m.id),
    }));

    const rawItems = bundle.feed_items ?? [];
    const mapped = rawItems.map((entry) => {
      if (entry.kind === 'post') {
        return {
          kind: 'post' as const,
          id: entry.id,
          time: entry.time,
          item: {
            id: entry.id,
            organization_id: entry.organization_id ?? '',
            body: entry.body ?? '',
            attachments: normalizeAttachments(entry.attachments),
            created_at: entry.time,
            organizations: entry.organizations,
          },
        };
      }
      if (entry.kind === 'player') {
        return {
          kind: 'player' as const,
          id: entry.id,
          time: entry.time,
          item: {
            id: entry.id,
            organization_id: entry.organization_id ?? '',
            player_id: entry.player_id ?? '',
            message: entry.message,
            created_at: entry.time,
            organizations: entry.organizations,
          },
          player: entry.profile ?? undefined,
        };
      }
      if (entry.kind === 'event') {
        return {
          kind: 'event' as const,
          id: entry.id,
          time: entry.time,
          item: {
            id: entry.id,
            organization_id: entry.organization_id ?? '',
            title: entry.title ?? '',
            description: entry.description,
            starts_at: entry.starts_at ?? entry.time,
            ends_at: entry.ends_at ?? entry.time,
            time_zone: entry.time_zone ?? 'UTC',
            status: entry.status ?? 'published',
            updated_at: entry.time,
            location: entry.location,
            organizations: entry.organizations,
          },
        };
      }
      return {
        kind: 'member_post' as const,
        id: entry.id,
        time: entry.time,
        item: {
          id: entry.id,
          author_id: entry.author_id ?? '',
          body: entry.body ?? '',
          attachments: normalizeAttachments(entry.attachments),
          audience: entry.audience ?? 'connections',
          created_at: entry.time,
        },
        author: entry.profile ?? undefined,
      };
    });

    const sliced = sliceCursorPage(mapped, PAGE_LIMIT, (item) => ({
      at: item.time,
      id: item.id,
    }));
    pageItems = sliced.page;
    nextCursor = sliced.nextCursor;
  } else {
    // Fallback path when migration 0004 (get_home_feed_bundle) has not been applied yet
    const [followRes, orgsRes, connRes, memberCandidatesRes] = await Promise.all([
      supabase.from('organization_follows').select('organization_id').eq('member_id', shell.user.id),
      supabase
        .from('organizations')
        .select('id,name,sport_or_game,organization_type,claim_status,description,location')
        .eq('is_listed', true)
        .eq('is_suspended', false)
        .order('name')
        .limit(8),
      supabase
        .from('member_connections')
        .select('requester_id,recipient_id,status')
        .or(`requester_id.eq.${shell.user.id},recipient_id.eq.${shell.user.id}`)
        .in('status', ['pending', 'accepted']),
      supabase
        .from('profiles')
        .select('id,display_name,role,discipline,allow_networking_requests')
        .eq('onboarding_completed', true)
        .eq('is_discoverable', true)
        .eq('is_suspended', false)
        .neq('id', shell.user.id)
        .limit(6),
    ]);

    if (orgsRes.error) {
      const fallback = await supabase
        .from('organizations')
        .select('id,name,sport_or_game,description,location')
        .eq('is_listed', true)
        .order('name')
        .limit(8);
      organizations = (fallback.data || []).map((o) => ({
        ...o,
        organization_type: 'club' as const,
        claim_status: 'verified' as const,
      }));
    } else {
      organizations = (orgsRes.data || []) as Org[];
    }

    followedIds = (followRes.data || []).map((row) => row.organization_id);
    const connRows = (connRes.error ? [] : connRes.data || []) as {
      id?: string;
      requester_id: string;
      recipient_id: string;
      status: 'pending' | 'accepted';
    }[];

    const edgeState = classifyMemberEdges(
      shell.user.id,
      connRows.map((c, idx) => ({
        id: c.id ?? String(idx),
        requester_id: c.requester_id,
        recipient_id: c.recipient_id,
        status: c.status,
      })) as ConnectionEdge[],
    );
    const connectedIds = edgeState.connectedIds;
    connectedCount = connectedIds.length;
    const pendingOrConnectedIds = edgeState.pendingOrConnectedSet;
    const pendingOutgoingIds = edgeState.pendingOutgoingSet;

    let posts: PostRow[] = [];
    let events: EventRow[] = [];
    let playerRows: PlayerRow[] = [];

    if (followedIds.length > 0) {
      let postsQuery = supabase
        .from('posts')
        .select('id,organization_id,body,attachments,created_at,organizations(id,name,sport_or_game)')
        .in('organization_id', followedIds)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE_LIMIT + 1);

      let eventsQuery = supabase
        .from('events')
        .select('id,organization_id,title,description,starts_at,ends_at,time_zone,status,updated_at,location,organizations(id,name,sport_or_game)')
        .in('organization_id', followedIds)
        .in('status', ['published', 'rescheduled', 'cancelled'])
        .gte('ends_at', new Date().toISOString())
        .order('updated_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE_LIMIT + 1);

      let playersQuery = supabase
        .from('player_announcements')
        .select('id,organization_id,player_id,message,created_at,organizations(id,name,sport_or_game)')
        .in('organization_id', followedIds)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE_LIMIT + 1);

      if (cursor) {
        postsQuery = postsQuery.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
        eventsQuery = eventsQuery.or(`updated_at.lt.${cursor.at},and(updated_at.eq.${cursor.at},id.lt.${cursor.id})`);
        playersQuery = playersQuery.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
      }

      const [postsRes, eventsRes, playersRes] = await Promise.all([postsQuery, eventsQuery, playersQuery]);
      posts = (postsRes.data || []) as unknown as PostRow[];
      events = (eventsRes.data || []) as unknown as EventRow[];
      playerRows = (playersRes.data || []) as unknown as PlayerRow[];
    }

    let memberPosts: MemberPostRow[] = [];
    const memberAuthorScope = uniqueDefined([shell.user.id, ...connectedIds]);
    if (memberAuthorScope.length > 0) {
      let mpQuery = supabase
        .from('member_posts')
        .select('id,author_id,body,attachments,audience,created_at')
        .in('author_id', memberAuthorScope)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE_LIMIT + 1);

      if (cursor) {
        mpQuery = mpQuery.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
      }

      const mpRes = await mpQuery;
      if (!mpRes.error && mpRes.data) {
        memberPosts = mpRes.data as MemberPostRow[];
      }
    }

    const profileIdsNeeded = uniqueDefined([
      ...playerRows.map((row) => row.player_id),
      ...memberPosts.map((mp) => mp.author_id),
    ]);

    const { data: relatedProfiles } = profileIdsNeeded.length
      ? await supabase.from('profiles').select('id,display_name,discipline,role,avatar_path').in('id', profileIdsNeeded)
      : { data: [] };

    const profilesById = indexByKey(relatedProfiles || [], (p) => p.id);

    const combined = mergeChronologicalStreams<
      | { kind: 'post'; id: string; time: string; item: PostRow }
      | {
          kind: 'player';
          id: string;
          time: string;
          item: PlayerRow;
          player: { id: string; display_name: string | null; discipline: string | null; role: string | null; avatar_path?: string | null } | undefined;
        }
      | { kind: 'event'; id: string; time: string; item: EventRow }
      | {
          kind: 'member_post';
          id: string;
          time: string;
          item: MemberPostRow;
          author: { id: string; display_name: string | null; discipline: string | null; role: string | null; avatar_path?: string | null } | undefined;
        }
    >([
      posts.map((post) => ({
        kind: 'post' as const,
        id: post.id,
        time: post.created_at,
        item: post,
      })),
      playerRows.map((entry) => ({
        kind: 'player' as const,
        id: entry.id,
        time: entry.created_at,
        item: entry,
        player: profilesById.get(entry.player_id),
      })),
      events.map((event) => ({
        kind: 'event' as const,
        id: event.id,
        time: event.updated_at,
        item: event,
      })),
      memberPosts.map((mp) => ({
        kind: 'member_post' as const,
        id: mp.id,
        time: mp.created_at,
        item: mp,
        author: profilesById.get(mp.author_id),
      })),
    ]);

    const sliced = sliceCursorPage(combined, PAGE_LIMIT, (item) => ({
      at: item.time,
      id: item.id,
    }));
    pageItems = sliced.page;
    nextCursor = sliced.nextCursor;

    memberSuggestions = (
      memberCandidatesRes.error ? [] : memberCandidatesRes.data || []
    )
      .filter((m) => m.display_name && !pendingOrConnectedIds.has(m.id))
      .slice(0, 2)
      .map((m) => ({
        id: m.id,
        display_name: m.display_name as string,
        role: m.role,
        discipline: m.discipline,
        allow_networking_requests: m.allow_networking_requests ?? true,
        isPending: pendingOutgoingIds.has(m.id),
      }));
  }

  const allAttachmentPaths = pageItems.flatMap((entry) => {
    if (entry.kind === 'post' || entry.kind === 'member_post') {
      return normalizeAttachments(entry.item.attachments).map((att) => att.path);
    }
    return [];
  });
  const signedAttachmentMap = await createSignedAttachmentMap(supabase, allAttachmentPaths);

  const followedSet = new Set(followedIds);
  const discoveryOrgs = [
    ...organizations.filter((org) => !followedSet.has(org.id)),
    ...organizations.filter((org) => followedSet.has(org.id)),
  ].slice(0, 2);

  const publishingBlocked = shell.controls.maintenance_mode || shell.controls.publishing_paused;
  const isFirstUseEmpty = followedIds.length === 0 && connectedCount === 0 && pageItems.length === 0;

  const rightRail = (
    <div className="surface-card discovery-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
        <h2 className="t-title-md">Explore directory</h2>
        <Link href="/organizations" className="text-action-link t-label-sm">
          See all
        </Link>
      </div>

      <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
        Browse public organizations and registered AtheLix members.
      </p>

      <div className="discovery-list">
        {discoveryOrgs.map((org) => {
          const isFollowing = followedSet.has(org.id);
          return (
            <article key={org.id} className="inset-box discovery-mini-card">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-xs)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <Link href={`/organizations/${org.id}`} className="t-label-lg text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                    {org.name}
                  </Link>
                  <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                    {org.sport_or_game}
                  </span>
                </div>
                <ClaimBadge status={org.claim_status} />
              </div>

              {isFollowing ? (
                <form action={unfollowOrganization}>
                  <input type="hidden" name="organizationId" value={org.id} />
                  <input type="hidden" name="returnTo" value="/home" />
                  <SubmitButton pendingLabel="Updating…" className="btn btn-secondary btn-sm btn-wide">
                    <Check size={16} aria-hidden="true" />
                    <span>Following</span>
                  </SubmitButton>
                </form>
              ) : (
                <form action={followOrganization}>
                  <input type="hidden" name="organizationId" value={org.id} />
                  <input type="hidden" name="returnTo" value="/home" />
                  <SubmitButton pendingLabel="Following…" className="btn btn-primary btn-sm btn-wide">
                    <Plus size={16} aria-hidden="true" />
                    <span>Follow</span>
                  </SubmitButton>
                </form>
              )}
            </article>
          );
        })}

        {memberSuggestions.map((member) => (
          <article key={member.id} className="inset-box discovery-mini-card">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Link href={`/network/${member.id}`} className="t-label-lg text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                {member.display_name}
              </Link>
              <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                {[member.role, member.discipline, 'Registered'].filter(Boolean).join(' · ')}
              </span>
            </div>

            {member.isPending ? (
              <span className="pill" style={{ justifyContent: 'center' }}>
                <Clock size={14} aria-hidden="true" />
                <span>Pending</span>
              </span>
            ) : member.allow_networking_requests ? (
              <form action={sendConnectionRequest}>
                <input type="hidden" name="recipientId" value={member.id} />
                <input type="hidden" name="returnTo" value="/home" />
                <SubmitButton pendingLabel="Sending…" className="btn btn-secondary btn-sm btn-wide">
                  <UserPlus size={16} aria-hidden="true" />
                  <span>Start Networking</span>
                </SubmitButton>
              </form>
            ) : null}
          </article>
        ))}

        {discoveryOrgs.length === 0 && memberSuggestions.length === 0 && (
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            No additional organizations or members to suggest right now.
          </p>
        )}
      </div>

      <div
        style={{
          paddingTop: 'var(--space-md)',
          borderTop: '1px solid var(--outline)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-xs)',
        }}
      >
        <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
          Do not see your organization?
        </span>
        <Link href="/organizations/request" className="text-action-link">
          <span>Request a listing</span>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );

  return (
    <AppShell shell={shell} active="home" mobileTitle="Home" rightRail={rightRail}>
      {/* Editorial Sports Hero with Track/Court Linework */}
      <section aria-label="Community dispatch" className="hero-dispatch">
        <svg aria-hidden="true" className="hero-dispatch-svg" viewBox="0 0 600 220" fill="none" preserveAspectRatio="xMidYMid slice">
          <rect x="24" y="20" width="552" height="180" rx="16" stroke="currentColor" strokeWidth="1.5" />
          <rect x="44" y="36" width="512" height="148" rx="12" stroke="currentColor" strokeWidth="1" />
          <line x1="300" y1="20" x2="300" y2="200" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="300" cy="110" r="42" stroke="currentColor" strokeWidth="1.5" />
          <line x1="24" y1="110" x2="90" y2="110" stroke="currentColor" strokeWidth="1" />
          <line x1="510" y1="110" x2="576" y2="110" stroke="currentColor" strokeWidth="1" />
        </svg>

        <div className="hero-dispatch-inner">
          <div className="hero-dispatch-top">
            <div className="scoreboard-badge">
              <Trophy size={14} aria-hidden="true" />
              <span>Field &amp; Arena Dispatch</span>
            </div>
            <span className="t-label-sm tabular-nums">Sports · Esports · Verified Records</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
            <h1 className="t-display">Home feed</h1>
            <p className="t-body-md" style={{ maxWidth: '58ch' }}>
              Verified updates from organizations you follow, upcoming event changes, and shared activity from your accepted connections.
            </p>
          </div>
        </div>
      </section>

      {params.error && <FeedbackBanner variant="error" title="Action failed" message={params.error} />}
      {params.posted && <FeedbackBanner variant="success" message="Your member post has been published." />}
      {params.requested === 'sent' && <FeedbackBanner variant="success" message="Networking connection request sent." />}

      {/* Compact Member Post Composer */}
      {!publishingBlocked && (
        <details className="surface-card" style={{ padding: 'var(--space-lg)' }}>
          <summary className="t-label-lg" style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Share an update with your network</span>
            <span className="t-label-sm" style={{ color: 'var(--primary)' }}>Compose post</span>
          </summary>
          <div style={{ marginTop: 'var(--space-md)' }}>
            <MemberPostComposer
              userId={shell.user.id}
              returnTo="/home"
              placeholder="Share training notes, match results, or availability…"
            />
          </div>
        </details>
      )}

      {/* Feed Content or Discovery-Led Empty States */}
      {isFirstUseEmpty ? (
        <section className="surface-card empty-state-card">
          <div className="icon-circle">
            <Compass size={24} aria-hidden="true" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            <h2 className="t-headline-md">Build your sports &amp; esports network</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)', maxWidth: '58ch' }}>
              Your feed is empty because you are not following any organizations or connected with members yet. Start by exploring verified teams, leagues, clubs, and registered members.
            </p>
          </div>
          <div className="empty-cta-row">
            <Link href="/organizations" className="btn btn-primary">
              <Compass size={18} aria-hidden="true" />
              <span>Explore Organizations</span>
            </Link>
            <Link href="/organizations?tab=people" className="btn btn-secondary">
              <Users size={18} aria-hidden="true" />
              <span>Find Members</span>
            </Link>
            <Link href="/organizations/request" className="btn btn-secondary">
              <Building2 size={18} aria-hidden="true" />
              <span>Request an Organization Listing</span>
            </Link>
          </div>
        </section>
      ) : pageItems.length === 0 ? (
        <section className="surface-card empty-state-card">
          <div className="icon-circle">
            <CheckCircle2 size={24} aria-hidden="true" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            <h2 className="t-headline-md">You are all caught up</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)', maxWidth: '56ch' }}>
              Followed organizations and accepted connections have not shared any new updates recently.
            </p>
          </div>
          <Link href="/organizations" className="btn btn-secondary">
            <span>Explore Organizations &amp; People</span>
          </Link>
        </section>
      ) : (
        <div className="feed-list">
          {pageItems.map((entry) => {
            if (entry.kind === 'post') {
              const post = entry.item;
              const orgId = post.organizations?.id || post.organization_id;
              return (
                <article key={`post-${post.id}`} className="surface-card feed-card">
                  <header className="feed-card-head">
                    <div className="feed-card-author">
                      <div className="icon-square" aria-hidden="true">
                        <Users size={20} />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <Link href={`/organizations/${orgId}`} className="t-title-md text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                          {post.organizations?.name || 'Organization'}
                        </Link>
                        <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                          {post.organizations?.sport_or_game} · {formatDate(post.created_at, true)}
                        </span>
                      </div>
                    </div>
                    <span className="pill">
                      <FileText size={14} aria-hidden="true" />
                      <span>Organization post</span>
                    </span>
                  </header>

                  <p className="t-body-lg feed-card-body">{post.body}</p>

                  <PostAttachmentsGallery
                    attachments={resolvePostAttachments(post.attachments, signedAttachmentMap)}
                  />

                  <footer className="feed-card-footer">
                    <Link href={`/organizations/${orgId}`} className="text-action-link">
                      <span>View organization</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </footer>
                </article>
              );
            }

            if (entry.kind === 'event') {
              const event = entry.item;
              const orgId = event.organizations?.id || event.organization_id;
              const isChange = event.status === 'rescheduled' || event.status === 'cancelled';

              return (
                <article key={`event-${event.id}`} className="surface-card feed-card">
                  <header className="feed-card-head">
                    <div className="feed-card-author">
                      <div className="icon-square" aria-hidden="true">
                        <CalendarDays size={20} />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <Link href={`/organizations/${orgId}`} className="t-title-md text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                          {event.organizations?.name || 'Organization'}
                        </Link>
                        <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                          {event.organizations?.sport_or_game} · {formatDate(event.updated_at, true)}
                        </span>
                      </div>
                    </div>

                    <span role="status" className={isChange ? 'pill pill-error' : 'pill pill-primary-soft'}>
                      {isChange ? <RefreshCw size={14} aria-hidden="true" /> : <CalendarDays size={14} aria-hidden="true" />}
                      <span>
                        {event.status === 'cancelled'
                          ? 'Event cancelled'
                          : event.status === 'rescheduled'
                            ? 'Event change'
                            : 'Scheduled event'}
                      </span>
                    </span>
                  </header>

                  <div className="inset-box event-inset">
                    <h2 className="t-headline-md">{event.title}</h2>
                    {event.description && (
                      <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                        {event.description}
                      </p>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
                      <div className="event-meta-row">
                        <CalendarDays size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                        <span className="t-body-md tabular-nums">
                          {formatDate(event.starts_at, true, event.time_zone)} – {formatTimeOnly(event.ends_at, event.time_zone)} ({event.time_zone})
                        </span>
                      </div>
                      {event.location && (
                        <div className="event-meta-row">
                          <MapPin size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                          <span className="t-body-md">{event.location}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <footer className="feed-card-footer">
                    <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                      Organization event
                    </span>
                    <Link href={`/organizations/${orgId}`} className="text-action-link">
                      <span>Open event details</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </footer>
                </article>
              );
            }

            if (entry.kind === 'member_post') {
              const mp = entry.item;
              const isSelf = mp.author_id === shell.user.id;
              return (
                <article key={`mp-${mp.id}`} className="surface-card feed-card">
                  <header className="feed-card-head">
                    <div className="feed-card-author">
                      <MemberAvatar
                        avatarPath={entry.author?.avatar_path}
                        name={entry.author?.display_name}
                        size={40}
                      />
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <Link href={`/network/${mp.author_id}`} className="t-title-md text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                          {entry.author?.display_name || 'Community member'}
                        </Link>
                        <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                          {[entry.author?.role, entry.author?.discipline, formatDate(mp.created_at, true)].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                    </div>

                    <span className="pill pill-primary-soft">
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>{isSelf ? 'Your update' : 'Connected member'}</span>
                    </span>
                  </header>

                  <p className="t-body-lg feed-card-body">{mp.body}</p>

                  <PostAttachmentsGallery
                    attachments={resolvePostAttachments(mp.attachments, signedAttachmentMap)}
                  />
                </article>
              );
            }

            const announcement = entry.item;
            const orgId = announcement.organizations?.id || announcement.organization_id;
            const playerName = entry.player?.display_name || 'A new player';
            const sport = announcement.organizations?.sport_or_game || entry.player?.discipline || 'the team';

            return (
              <article key={`player-${announcement.id}`} className="surface-card feed-card">
                <header className="feed-card-head">
                  <div className="feed-card-author">
                    <div className="icon-square" aria-hidden="true">
                      <UserPlus size={20} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <Link href={`/organizations/${orgId}`} className="t-title-md text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                        {announcement.organizations?.name || 'Organization'}
                      </Link>
                      <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                        {formatDate(announcement.created_at, true)}
                      </span>
                    </div>
                  </div>

                  <span role="status" className="pill pill-secondary">
                    <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                    <span>Consented roster</span>
                  </span>
                </header>

                <p className="t-body-lg">
                  <strong>{playerName}</strong> has been announced on the <strong>{announcement.organizations?.name}</strong> roster for {sport}.
                  {announcement.message ? ` ${announcement.message}` : ''}
                </p>

                <div className="inset-box" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
                  <Shield size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                  <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                    Published with active member consent
                  </span>
                </div>
              </article>
            );
          })}

          {(nextCursor || params.cursor) && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-md)' }}>
              {params.cursor ? (
                <Link href="/home" className="btn btn-secondary btn-sm">
                  Back to latest
                </Link>
              ) : (
                <span />
              )}
              {nextCursor && (
                <Link href={`/home?cursor=${encodeURIComponent(nextCursor)}`} className="btn btn-secondary btn-sm">
                  Older updates
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}

function formatDate(value: string, withTime = false, timeZone?: string) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' as const } : {}),
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}

function formatTimeOnly(value: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}
