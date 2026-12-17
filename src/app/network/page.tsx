import type { Metadata } from 'next';
import Link from 'next/link';
import { indexByKey, uniqueDefined } from '@algorithms/hash-lookup';
import {
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { MemberAvatar } from '@/components/MemberAvatar';
import { MemberPostComposer } from '@/components/MemberPostComposer';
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
import {
  acceptConnectionRequest,
  cancelConnectionRequest,
  declineConnectionRequest,
  removeConnection,
  unblockMember,
} from './actions';

export const metadata: Metadata = {
  title: 'Network',
};

export const dynamic = 'force-dynamic';

type ConnectionRow = {
  id: string;
  requester_id: string;
  recipient_id: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
  updated_at: string;
};

type ProfileMini = {
  id: string;
  display_name: string | null;
  role: string | null;
  discipline: string | null;
  location: string | null;
  avatar_path?: string | null;
};

type NetworkHubPayload = {
  connections: (ConnectionRow & { other_profile: ProfileMini | null })[] | null;
  blocks: { blocked_id: string; created_at: string; blocked_profile: ProfileMini | null }[] | null;
  own_posts: { id: string; body: string; attachments?: PostAttachment[]; audience: string; created_at: string }[] | null;
};

export default async function NetworkPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; network?: string; posted?: string }>;
}) {
  const [params, preClient] = await Promise.all([searchParams, createClient()]);
  const [{ supabase, shell }, hubRes] = await Promise.all([
    getShellContext({ requireOnboarded: true }),
    preClient
      ? preClient.rpc('get_network_hub')
      : Promise.resolve({ data: null, error: { message: 'Missing client' } }),
  ]);

  let connections: ConnectionRow[] = [];
  let blocks: { blocked_id: string; created_at: string }[] = [];
  let ownPosts: { id: string; body: string; attachments?: PostAttachment[]; audience: string; created_at: string }[] = [];
  const profileById = new Map<string, ProfileMini>();

  if (!hubRes.error && hubRes.data) {
    const hub = hubRes.data as NetworkHubPayload;
    connections = (hub.connections ?? []).map((c) => {
      if (c.other_profile?.id) {
        profileById.set(c.other_profile.id, c.other_profile);
      }
      return {
        id: c.id,
        requester_id: c.requester_id,
        recipient_id: c.recipient_id,
        status: c.status,
        created_at: c.created_at,
        updated_at: c.updated_at,
      };
    });
    blocks = (hub.blocks ?? []).map((b) => {
      if (b.blocked_profile?.id) {
        profileById.set(b.blocked_profile.id, b.blocked_profile);
      }
      return { blocked_id: b.blocked_id, created_at: b.created_at };
    });
    ownPosts = hub.own_posts ?? [];
  } else {
    const [connectionsRes, blocksRes, ownPostsRes] = await Promise.all([
      supabase
        .from('member_connections')
        .select('id,requester_id,recipient_id,status,created_at,updated_at')
        .or(`requester_id.eq.${shell.user.id},recipient_id.eq.${shell.user.id}`)
        .in('status', ['pending', 'accepted'])
        .order('updated_at', { ascending: false }),
      supabase
        .from('member_blocks')
        .select('blocked_id,created_at')
        .eq('blocker_id', shell.user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('member_posts')
        .select('id,body,attachments,audience,created_at')
        .eq('author_id', shell.user.id)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    connections = (connectionsRes.error ? [] : connectionsRes.data || []) as ConnectionRow[];
    blocks = (blocksRes.error ? [] : blocksRes.data || []) as { blocked_id: string; created_at: string }[];
    ownPosts = (ownPostsRes.data ?? []) as { id: string; body: string; attachments?: PostAttachment[]; audience: string; created_at: string }[];

    const otherIds = uniqueDefined([
      ...connections.map((c) => (c.requester_id === shell.user.id ? c.recipient_id : c.requester_id)),
      ...blocks.map((b) => b.blocked_id),
    ]);

    const { data: profileRows } = otherIds.length
      ? await supabase.from('profiles').select('id,display_name,role,discipline,location,avatar_path').in('id', otherIds)
      : { data: [] };

    for (const [id, profile] of indexByKey((profileRows || []) as ProfileMini[], (p) => p.id)) {
      profileById.set(id, profile);
    }
  }

  const signedAttachmentMap = await createSignedAttachmentMap(
    supabase,
    ownPosts.flatMap((post) => normalizeAttachments(post.attachments).map((att) => att.path)),
  );

  const incoming = connections.filter((c) => c.status === 'pending' && c.recipient_id === shell.user.id);
  const outgoing = connections.filter((c) => c.status === 'pending' && c.requester_id === shell.user.id);
  const accepted = connections.filter((c) => c.status === 'accepted');
  const publishingBlocked = shell.controls.maintenance_mode || shell.controls.publishing_paused;

  return (
    <AppShell shell={shell} active="network" mobileTitle="Network">
      <header className="page-head-row">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
          <h1 className="t-display">Member network</h1>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            Manage connection requests, share updates with explicit audience controls, and configure discoverability privacy.
          </p>
        </div>

        <Link href="/organizations?tab=people" className="btn btn-primary btn-sm">
          <Users size={16} aria-hidden="true" />
          <span>Find Members</span>
        </Link>
      </header>

      {params.error && <FeedbackBanner variant="error" title="Action failed" message={params.error} />}
      {params.network && (
        <FeedbackBanner variant="success" message={`Connection status updated (${params.network}).`} />
      )}
      {params.posted && <FeedbackBanner variant="success" message="Your member update has been shared." />}

      {/* Share a Member Update with Explicit Audience Controls */}
      <section className="surface-card settings-section-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
          <div>
            <h2 className="t-headline-editorial">Share a member update</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Only members permitted by your selected audience will see this post on Home or your profile.
            </p>
          </div>
          <Link href={`/network/${shell.user.id}`} className="text-action-link t-label-sm">
            <span>View my profile</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        {publishingBlocked ? (
          <FeedbackBanner
            variant="error"
            title="Publishing paused"
            message="Post publishing is temporarily paused by platform administrators."
          />
        ) : (
          <MemberPostComposer
            userId={shell.user.id}
            returnTo="/network"
            placeholder="Share training progress, match availability, or a community note…"
            submitLabel="Share update"
            audienceVariant="detailed"
          />
        )}
      </section>

      {/* Incoming & Outgoing Requests Split Grid */}
      <div className="network-split-grid">
        {/* Incoming Requests */}
        <section aria-label="Incoming connection requests" className="surface-card settings-section-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 className="t-headline-editorial">Incoming requests</h2>
            <span className={incoming.length > 0 ? 'pill pill-highlight tabular-nums' : 'pill tabular-nums'}>
              {incoming.length} pending
            </span>
          </div>

          {incoming.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
              {incoming.map((req) => {
                const sender = profileById.get(req.requester_id);
                return (
                  <article key={req.id} className="inset-box" style={{ padding: 'var(--space-lg)', display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <Link href={`/network/${req.requester_id}`} className="t-title-md text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                        {sender?.display_name || 'Community member'}
                      </Link>
                      <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                        {[sender?.role, sender?.discipline].filter(Boolean).join(' · ')} · Sent{' '}
                        {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(req.created_at))}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-sm)' }}>
                      <form action={acceptConnectionRequest}>
                        <input type="hidden" name="connectionId" value={req.id} />
                        <input type="hidden" name="returnTo" value="/network" />
                        <SubmitButton pendingLabel="Accepting…" className="btn btn-primary btn-sm">
                          <Check size={16} aria-hidden="true" />
                          <span>Accept</span>
                        </SubmitButton>
                      </form>

                      <form action={declineConnectionRequest}>
                        <input type="hidden" name="connectionId" value={req.id} />
                        <input type="hidden" name="returnTo" value="/network" />
                        <SubmitButton pendingLabel="Declining…" className="btn btn-danger btn-sm">
                          <X size={16} aria-hidden="true" />
                          <span>Decline</span>
                        </SubmitButton>
                      </form>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              No incoming connection requests right now.
            </p>
          )}
        </section>

        {/* Outgoing Pending Requests */}
        <section aria-label="Sent pending requests" className="surface-card settings-section-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 className="t-headline-editorial">Sent requests</h2>
            <span className="pill tabular-nums">{outgoing.length} pending</span>
          </div>

          {outgoing.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
              {outgoing.map((req) => {
                const recipient = profileById.get(req.recipient_id);
                return (
                  <article key={req.id} className="inset-box consent-row">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <Link href={`/network/${req.recipient_id}`} className="t-title-md text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                        {recipient?.display_name || 'Community member'}
                      </Link>
                      <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                        <Clock size={13} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />
                        Pending response
                      </span>
                    </div>

                    <form action={cancelConnectionRequest}>
                      <input type="hidden" name="connectionId" value={req.id} />
                      <input type="hidden" name="returnTo" value="/network" />
                      <SubmitButton pendingLabel="Cancelling…" className="btn btn-secondary btn-sm">
                        Cancel request
                      </SubmitButton>
                    </form>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              You have no pending outgoing requests. Browse the People directory to start networking.
            </p>
          )}
        </section>
      </div>

      {/* Accepted Connections */}
      <section aria-label="Accepted connections" className="surface-card settings-section-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
          <h2 className="t-headline-editorial">Your connections</h2>
          <span className="pill pill-secondary tabular-nums">
            <UserCheck size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>{accepted.length} connected</span>
          </span>
        </div>

        {accepted.length > 0 ? (
          <div className="org-cards-grid">
            {accepted.map((conn) => {
              const otherId = conn.requester_id === shell.user.id ? conn.recipient_id : conn.requester_id;
              const member = profileById.get(otherId);
              return (
                <article key={conn.id} className="inset-box consent-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)', minWidth: 0 }}>
                    <MemberAvatar avatarPath={member?.avatar_path} name={member?.display_name} size={36} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                      <Link href={`/network/${otherId}`} className="t-title-md text-action-link" style={{ color: 'var(--on-surface)', padding: 0 }}>
                        {member?.display_name || 'Community member'}
                      </Link>
                      <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                        {[member?.role, member?.discipline, member?.location].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
                    <Link href={`/network/${otherId}`} className="text-action-link t-label-sm">
                      Profile
                    </Link>
                    <form action={removeConnection}>
                      <input type="hidden" name="connectionId" value={conn.id} />
                      <input type="hidden" name="returnTo" value="/network" />
                      <SubmitButton pendingLabel="Removing…" className="btn btn-secondary btn-sm">
                        <UserMinus size={15} aria-hidden="true" />
                        <span>Remove</span>
                      </SubmitButton>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', alignItems: 'flex-start' }}>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              You have not connected with any members yet. Explore registered members to start networking.
            </p>
            <Link href="/organizations?tab=people" className="btn btn-secondary btn-sm">
              Browse People directory
            </Link>
          </div>
        )}
      </section>

      {/* Own Shared Updates */}
      {ownPosts.length > 0 && (
        <section className="surface-card settings-section-card">
          <h2 className="t-headline-editorial">Your recent member posts</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
            {ownPosts.map((post) => (
              <article key={post.id} className="inset-box" style={{ padding: 'var(--space-lg)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
                  <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                    {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(
                      new Date(post.created_at),
                    )}
                  </span>
                  <span className="pill">
                    {post.audience === 'public' ? (
                      <Globe size={13} aria-hidden="true" />
                    ) : post.audience === 'private' ? (
                      <Lock size={13} aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={13} aria-hidden="true" />
                    )}
                    <span>
                      {post.audience === 'public'
                        ? 'Public'
                        : post.audience === 'private'
                          ? 'Only me'
                          : 'Connections only'}
                    </span>
                  </span>
                </div>
                <p className="t-body-md feed-card-body">{post.body}</p>
                <PostAttachmentsGallery
                  attachments={resolvePostAttachments(post.attachments, signedAttachmentMap)}
                />
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Privacy link (single source of truth in Settings) */}
      <section className="surface-card settings-section-card">
        <div className="page-header-row" style={{ alignItems: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 className="t-title-md">Discoverability &amp; request privacy</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              {shell.profile.is_discoverable ? 'Visible in People directory' : 'Hidden from People directory'} ·{' '}
              {shell.profile.allow_networking_requests ? 'Connection requests enabled' : 'Connection requests paused'}
            </p>
          </div>
          <Link href="/settings#privacy" className="btn btn-secondary btn-sm">
            Manage in Settings
          </Link>
        </div>
      </section>

      {/* Blocked Members */}
      {blocks.length > 0 && (
        <section className="surface-card settings-section-card">
          <h2 className="t-headline-editorial">Blocked members</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
            {blocks.map((b) => {
              const blockedProfile = profileById.get(b.blocked_id);
              return (
                <article key={b.blocked_id} className="inset-box consent-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
                    <Ban size={16} style={{ color: 'var(--on-error-container)' }} aria-hidden="true" />
                    <span className="t-title-md">{blockedProfile?.display_name || 'Blocked member'}</span>
                  </div>
                  <form action={unblockMember}>
                    <input type="hidden" name="targetUserId" value={b.blocked_id} />
                    <input type="hidden" name="returnTo" value="/network" />
                    <SubmitButton pendingLabel="Unblocking…" className="btn btn-secondary btn-sm">
                      Unblock
                    </SubmitButton>
                  </form>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </AppShell>
  );
}
