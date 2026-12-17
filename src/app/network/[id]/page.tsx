import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  Globe,
  Lock,
  UserMinus,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { MemberAvatar } from '@/components/MemberAvatar';
import { PostAttachmentsGallery } from '@/components/PostAttachmentsGallery';
import { SubmitButton } from '@/components/SubmitButton';
import { getShellContext } from '@/lib/app-shell';
import {
  createSignedAttachmentMap,
  normalizeAttachments,
  resolvePostAttachments,
} from '@/lib/attachments';
import { submitContentReport } from '@/app/reports/actions';
import {
  acceptConnectionRequest,
  blockMember,
  cancelConnectionRequest,
  declineConnectionRequest,
  removeConnection,
  sendConnectionRequest,
  unblockMember,
} from '../actions';

export const dynamic = 'force-dynamic';

export default async function MemberProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; network?: string; requested?: string; reported?: string }>;
}) {
  const { id } = await params;
  const { supabase, shell } = await getShellContext({ requireOnboarded: true });
  const query = await searchParams;

  const isSelf = id === shell.user.id;

  const [profileRes, connectionsRes, blocksRes, postsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id,display_name,discipline,role,location,bio,avatar_path,onboarding_completed,allow_networking_requests,is_suspended')
      .eq('id', id)
      .maybeSingle(),
    isSelf
      ? Promise.resolve({ data: [] })
      : supabase
          .from('member_connections')
          .select('id,requester_id,recipient_id,status,updated_at')
          .or(`and(requester_id.eq.${shell.user.id},recipient_id.eq.${id}),and(requester_id.eq.${id},recipient_id.eq.${shell.user.id})`)
          .order('updated_at', { ascending: false })
          .limit(1),
    isSelf
      ? Promise.resolve({ data: [] })
      : supabase
          .from('member_blocks')
          .select('blocker_id,blocked_id')
          .or(`and(blocker_id.eq.${shell.user.id},blocked_id.eq.${id}),and(blocker_id.eq.${id},blocked_id.eq.${shell.user.id})`),
    supabase
      .from('member_posts')
      .select('id,body,attachments,audience,created_at')
      .eq('author_id', id)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const member = profileRes.data;
  if (!member || (!member.onboarding_completed && !isSelf) || (member.is_suspended && !shell.isAdmin && !isSelf)) {
    notFound();
  }

  const blockRows = (blocksRes.data || []) as { blocker_id: string; blocked_id: string }[];
  const viewerBlockedTarget = blockRows.some((b) => b.blocker_id === shell.user.id);
  const targetBlockedViewer = blockRows.some((b) => b.blocker_id === id);
  const isBlocked = viewerBlockedTarget || targetBlockedViewer;

  const latestConnection = ((connectionsRes.data || []) as {
    id: string;
    requester_id: string;
    recipient_id: string;
    status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  }[])[0];

  const badgeMeta = getConnectionBadge({
    isSelf,
    isBlocked,
    conn: latestConnection,
    viewerId: shell.user.id,
  });

  const returnTo = `/network/${id}`;
  const rawMemberPosts = (!postsRes.error && postsRes.data ? postsRes.data : []) as {
    id: string;
    body: string;
    attachments?: unknown;
    audience: string;
    created_at: string;
  }[];
  const signedMap = await createSignedAttachmentMap(
    supabase,
    rawMemberPosts.flatMap((post) => normalizeAttachments(post.attachments).map((att) => att.path)),
  );

  return (
    <AppShell shell={shell} active="network" mobileTitle={member.display_name || 'Member'}>
      <div>
        <Link href="/organizations?tab=people" className="text-action-link">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Back to People directory</span>
        </Link>
      </div>

      {query.error && <FeedbackBanner variant="error" title="Action failed" message={query.error} />}
      {query.requested === 'sent' && <FeedbackBanner variant="success" message="Connection request sent." />}
      {query.network && <FeedbackBanner variant="success" message={`Connection status updated (${query.network}).`} />}
      {query.reported && (
        <FeedbackBanner variant="success" message="Your report has been submitted for administrator review." />
      )}

      <section aria-label="Registered member profile" className="surface-card org-hero-card">
        <div className="org-hero-top">
          <div className="org-hero-identity">
            <MemberAvatar avatarPath={member.avatar_path} name={member.display_name} size={64} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-sm)' }}>
                <h1 className="t-display">{member.display_name || 'AtheLix Member'}</h1>
                <span role="status" className={badgeMeta.pillClass}>
                  {badgeMeta.icon}
                  <span>{badgeMeta.label}</span>
                </span>
              </div>
              <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                {[member.role, member.discipline, member.location].filter(Boolean).join(' · ')}
              </span>
            </div>
          </div>

          {isSelf ? (
            <div className="org-hero-actions">
              <Link href="/settings#profile" className="btn btn-secondary btn-sm">
                Edit profile in Settings
              </Link>
            </div>
          ) : (
            <div className="org-hero-actions">
              {isBlocked ? (
                viewerBlockedTarget ? (
                  <form action={unblockMember}>
                    <input type="hidden" name="targetUserId" value={id} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <SubmitButton pendingLabel="Unblocking…" className="btn btn-secondary btn-sm">
                      Unblock member
                    </SubmitButton>
                  </form>
                ) : null
              ) : latestConnection?.status === 'accepted' ? (
                <form action={removeConnection}>
                  <input type="hidden" name="connectionId" value={latestConnection.id} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <SubmitButton pendingLabel="Removing…" className="btn btn-secondary btn-sm">
                    <UserMinus size={16} aria-hidden="true" />
                    <span>Remove connection</span>
                  </SubmitButton>
                </form>
              ) : latestConnection?.status === 'pending' ? (
                latestConnection.requester_id === shell.user.id ? (
                  <form action={cancelConnectionRequest}>
                    <input type="hidden" name="connectionId" value={latestConnection.id} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <SubmitButton pendingLabel="Cancelling…" className="btn btn-secondary btn-sm">
                      <Clock size={16} aria-hidden="true" />
                      <span>Cancel request</span>
                    </SubmitButton>
                  </form>
                ) : (
                  <>
                    <form action={acceptConnectionRequest}>
                      <input type="hidden" name="connectionId" value={latestConnection.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <SubmitButton pendingLabel="Accepting…" className="btn btn-primary btn-sm">
                        <Check size={16} aria-hidden="true" />
                        <span>Accept</span>
                      </SubmitButton>
                    </form>
                    <form action={declineConnectionRequest}>
                      <input type="hidden" name="connectionId" value={latestConnection.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <SubmitButton pendingLabel="Declining…" className="btn btn-danger btn-sm">
                        <X size={16} aria-hidden="true" />
                        <span>Decline</span>
                      </SubmitButton>
                    </form>
                  </>
                )
              ) : member.allow_networking_requests ? (
                <form action={sendConnectionRequest}>
                  <input type="hidden" name="recipientId" value={id} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <SubmitButton pendingLabel="Sending…" className="btn btn-primary">
                    <UserPlus size={18} aria-hidden="true" />
                    <span>Start Networking</span>
                  </SubmitButton>
                </form>
              ) : (
                <span className="pill">Incoming requests paused</span>
              )}

              {!viewerBlockedTarget && (
                <form action={blockMember}>
                  <input type="hidden" name="targetUserId" value={id} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <SubmitButton pendingLabel="Blocking…" className="btn btn-secondary btn-sm">
                    <Ban size={16} aria-hidden="true" />
                    <span>Block</span>
                  </SubmitButton>
                </form>
              )}
            </div>
          )}
        </div>

        <p className="t-body-lg" style={{ maxWidth: '62ch' }}>
          {member.bio || 'No bio added yet.'}
        </p>

        {!isSelf && (
          <details style={{ alignSelf: 'flex-start' }}>
            <summary className="text-action-link t-label-sm" style={{ cursor: 'pointer', color: 'var(--on-surface-variant)' }}>
              <Flag size={14} aria-hidden="true" />
              <span>Report member</span>
            </summary>
            <form action={submitContentReport} className="form-stack" style={{ marginTop: 'var(--space-sm)', maxWidth: 460 }}>
              <input type="hidden" name="targetType" value="member" />
              <input type="hidden" name="targetId" value={id} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <label className="field-group">
                <span className="field-label t-label-sm">Reason for report</span>
                <input
                  name="reason"
                  type="text"
                  required
                  minLength={3}
                  maxLength={1000}
                  placeholder="Describe safety or policy concern"
                  className="input-control"
                />
              </label>
              <SubmitButton pendingLabel="Submitting…" className="btn btn-danger btn-sm">
                Submit report
              </SubmitButton>
            </form>
          </details>
        )}

        {/* Shared Member Activity */}
        <div style={{ paddingTop: 'var(--space-md)', borderTop: '1px solid var(--outline)', display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
            <h2 className="t-title-md">Shared activity</h2>
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
              Visible only according to author&apos;s audience settings
            </span>
          </div>

          {rawMemberPosts.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
              {rawMemberPosts.map((post) => (
                <article key={post.id} className="inset-box" style={{ padding: 'var(--space-lg)', display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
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
                    attachments={resolvePostAttachments(post.attachments, signedMap)}
                  />
                </article>
              ))}
            </div>
          ) : (
            <div className="inset-box" style={{ padding: 'var(--space-lg)' }}>
              <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                No shared posts are visible to you here.
              </p>
            </div>
          )}
        </div>
      </section>
    </AppShell>
  );
}

function getConnectionBadge({
  isSelf,
  isBlocked,
  conn,
  viewerId,
}: {
  isSelf: boolean;
  isBlocked: boolean;
  conn?: { requester_id: string; status: 'pending' | 'accepted' | 'declined' | 'cancelled' };
  viewerId: string;
}) {
  if (isSelf) {
    return {
      label: 'Your profile',
      pillClass: 'pill pill-secondary',
      icon: <UserRound size={14} aria-hidden="true" />,
    };
  }
  if (isBlocked) {
    return {
      label: 'Blocked',
      pillClass: 'pill pill-error',
      icon: <Ban size={14} aria-hidden="true" />,
    };
  }
  if (!conn) {
    return {
      label: 'Not connected',
      pillClass: 'pill pill-primary-soft',
      icon: <UserPlus size={14} aria-hidden="true" />,
    };
  }
  if (conn.status === 'accepted') {
    return {
      label: 'Connected',
      pillClass: 'pill pill-secondary',
      icon: <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />,
    };
  }
  if (conn.status === 'pending') {
    return {
      label: conn.requester_id === viewerId ? 'Pending request' : 'Incoming request',
      pillClass: 'pill pill-highlight',
      icon: <Clock size={14} aria-hidden="true" />,
    };
  }
  if (conn.status === 'declined') {
    return {
      label: 'Declined',
      pillClass: 'pill',
      icon: <X size={14} aria-hidden="true" />,
    };
  }
  return {
    label: 'Cancelled',
    pillClass: 'pill',
    icon: <X size={14} aria-hidden="true" />,
  };
}
