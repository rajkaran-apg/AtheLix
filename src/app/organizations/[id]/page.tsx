import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Flag,
  Globe,
  Plus,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { ClaimBadge, type ClaimStatus, type OrgType } from '@/components/OrganizationDirectoryClient';
import {
  OrganizationProfileTabs,
  type ProfileEvent,
  type ProfilePost,
  type ProfileRosterItem,
} from '@/components/OrganizationProfileTabs';
import { SubmitButton } from '@/components/SubmitButton';
import { getShellContext } from '@/lib/app-shell';
import { createClient, getFastSessionUserId } from '@/lib/supabase/server';
import {
  createSignedAttachmentMap,
  normalizeAttachments,
  resolvePostAttachments,
} from '@/lib/attachments';
import { submitOrganizationClaim } from '@/app/organizations/request/actions';
import { submitContentReport } from '@/app/reports/actions';
import { followOrganization, unfollowOrganization } from '../../home/actions';

export const dynamic = 'force-dynamic';

const ORG_TYPE_LABELS: Record<OrgType, string> = {
  government: 'Government / Public Body',
  club: 'Private / Club',
  league: 'League',
  team: 'Team',
  esports: 'Esports',
};

export default async function OrganizationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; reported?: string }>;
}) {
  const [{ id }, query, preClient, fastUid] = await Promise.all([
    params,
    searchParams,
    createClient(),
    getFastSessionUserId(),
  ]);

  const [{ supabase, shell }, orgRes, followRes, postsRes, eventsRes, membershipRes, rosterRes] = await Promise.all([
    getShellContext({ requireOnboarded: true }),
    preClient && fastUid
      ? preClient
          .from('organizations')
          .select('id,name,sport_or_game,organization_type,claim_status,description,location,website_url,source_url,last_verified_at,is_suspended')
          .eq('id', id)
          .eq('is_listed', true)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    preClient && fastUid
      ? preClient
          .from('organization_follows')
          .select('organization_id')
          .eq('member_id', fastUid)
          .eq('organization_id', id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    preClient && fastUid
      ? preClient
          .from('posts')
          .select('id,body,attachments,created_at')
          .eq('organization_id', id)
          .eq('status', 'published')
          .order('created_at', { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [] }),
    preClient && fastUid
      ? preClient
          .from('events')
          .select('id,title,description,starts_at,ends_at,time_zone,location,status')
          .eq('organization_id', id)
          .in('status', ['published', 'rescheduled', 'cancelled'])
          .gte('ends_at', new Date().toISOString())
          .order('starts_at')
          .limit(10)
      : Promise.resolve({ data: [] }),
    preClient && fastUid
      ? preClient
          .from('organization_members')
          .select('role')
          .eq('organization_id', id)
          .eq('member_id', fastUid)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    preClient && fastUid
      ? preClient
          .from('player_announcements')
          .select('id,player_id,message,created_at')
          .eq('organization_id', id)
          .eq('status', 'published')
          .order('created_at', { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [] }),
  ]);

  let orgData = orgRes.data as {
    id: string;
    name: string;
    sport_or_game: string;
    organization_type: OrgType;
    claim_status: ClaimStatus;
    description: string | null;
    location: string | null;
    website_url: string | null;
    source_url: string | null;
    last_verified_at: string | null;
    is_suspended: boolean;
  } | null;

  if (orgRes.error) {
    const fallbackOrg = await supabase
      .from('organizations')
      .select('id,name,sport_or_game,description,location')
      .eq('id', id)
      .eq('is_listed', true)
      .maybeSingle();
    if (fallbackOrg.data) {
      orgData = {
        ...fallbackOrg.data,
        organization_type: 'club',
        claim_status: 'verified',
        website_url: null,
        source_url: null,
        last_verified_at: null,
        is_suspended: false,
      };
    }
  }

  if (!orgData || (orgData.is_suspended && !membershipRes.data && !shell.isAdmin)) notFound();

  const playerIds = [...new Set((rosterRes.data || []).map((entry) => entry.player_id))];
  const { data: rosterProfiles } = playerIds.length
    ? await supabase.from('profiles').select('id,display_name,discipline,role').in('id', playerIds)
    : { data: [] };

  const profileById = new Map((rosterProfiles || []).map((profile) => [profile.id, profile]));

  const rosterItems: ProfileRosterItem[] = (rosterRes.data || []).map((entry) => {
    const player = profileById.get(entry.player_id);
    return {
      id: entry.id,
      playerName: player?.display_name || 'AtheLix member',
      roleLabel: `${player?.role || 'Player'} · ${player?.discipline || orgData.sport_or_game}`,
      message: entry.message,
      createdAt: entry.created_at,
    };
  });

  const officialUrl = orgData.website_url || orgData.source_url;
  const rawPosts = (postsRes.data || []) as { id: string; body: string; attachments?: unknown; created_at: string }[];
  const signedMap = await createSignedAttachmentMap(
    supabase,
    rawPosts.flatMap((post) => normalizeAttachments(post.attachments).map((att) => att.path)),
  );
  const resolvedPosts: ProfilePost[] = rawPosts.map((post) => ({
    id: post.id,
    body: post.body,
    attachments: resolvePostAttachments(post.attachments, signedMap),
    created_at: post.created_at,
  }));

  return (
    <AppShell shell={shell} active="discover" mobileTitle={orgData.name}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
        <Link href="/organizations" className="text-action-link">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Back to Explore directory</span>
        </Link>
      </div>

      {query.error && <FeedbackBanner variant="error" title="Action failed" message={query.error} />}
      {query.reported && (
        <FeedbackBanner
          variant="success"
          message="Your report has been submitted to platform administrators for review."
        />
      )}

      {orgData.is_suspended && (
        <FeedbackBanner
          variant="error"
          title="Organization suspended"
          message="This organization is currently suspended from public discovery and publishing."
        />
      )}

      <section className="surface-card org-hero-card">
        <div className="org-hero-top">
          <div className="org-hero-identity">
            <div className="icon-square lg" aria-hidden="true">
              <Shield size={28} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-sm)' }}>
                <h1 className="t-display">{orgData.name}</h1>
                <ClaimBadge status={orgData.claim_status} />
              </div>
              <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                {orgData.sport_or_game} · {ORG_TYPE_LABELS[orgData.organization_type] || orgData.organization_type}
                {orgData.location ? ` · ${orgData.location}` : ''}
              </span>
              {officialUrl && (
                <a
                  href={officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-action-link t-label-sm"
                  style={{ padding: 0, alignSelf: 'flex-start' }}
                >
                  <Globe size={15} aria-hidden="true" />
                  <span>{officialUrl}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          <div className="org-hero-actions">
            {followRes.data ? (
              <form action={unfollowOrganization}>
                <input type="hidden" name="organizationId" value={orgData.id} />
                <input type="hidden" name="returnTo" value={`/organizations/${orgData.id}`} />
                <SubmitButton pendingLabel="Updating…" className="btn btn-secondary">
                  <Check size={18} aria-hidden="true" />
                  <span>Following</span>
                </SubmitButton>
              </form>
            ) : (
              <form action={followOrganization}>
                <input type="hidden" name="organizationId" value={orgData.id} />
                <input type="hidden" name="returnTo" value={`/organizations/${orgData.id}`} />
                <SubmitButton pendingLabel="Following…" className="btn btn-primary">
                  <Plus size={18} aria-hidden="true" />
                  <span>Follow organization</span>
                </SubmitButton>
              </form>
            )}

            {membershipRes.data && (
              <Link href={`/organizations/${id}/manage`} className="btn btn-secondary">
                <ShieldCheck size={18} aria-hidden="true" />
                <span>Manage organization</span>
              </Link>
            )}
          </div>
        </div>

        <p className="t-body-lg" style={{ maxWidth: '62ch' }}>
          {orgData.description || 'Public organization directory profile.'}
        </p>

        {orgData.last_verified_at && (
          <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
            Source verified {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(orgData.last_verified_at))}
            {orgData.claim_status === 'unclaimed'
              ? ' · Unclaimed public directory record (not an active AtheLix organization account)'
              : ''}
          </span>
        )}

        {orgData.claim_status === 'unclaimed' && !membershipRes.data && (
          <details className="inset-box" style={{ padding: 'var(--space-md)' }}>
            <summary className="t-label-lg" style={{ cursor: 'pointer', color: 'var(--primary)' }}>
              Represent {orgData.name}? Request to claim this listing
            </summary>
            <form action={submitOrganizationClaim} className="form-stack" style={{ marginTop: 'var(--space-md)' }}>
              <input type="hidden" name="organizationId" value={orgData.id} />
              <label className="field-group">
                <span className="field-label t-label-sm">Official website or verification link</span>
                <input
                  type="url"
                  name="websiteUrl"
                  defaultValue={orgData.website_url || ''}
                  placeholder="https://official-website.org"
                  className="input-control"
                />
              </label>
              <label className="field-group">
                <span className="field-label t-label-sm">
                  Your role &amp; verification note <span className="field-required">*</span>
                </span>
                <textarea
                  name="evidenceNote"
                  required
                  minLength={5}
                  maxLength={1000}
                  rows={2}
                  placeholder="Describe your official authorization to manage this organization."
                  className="textarea-control"
                />
              </label>
              <SubmitButton pendingLabel="Submitting claim…" className="btn btn-primary btn-sm" >
                Submit claim for moderator review
              </SubmitButton>
            </form>
          </details>
        )}

        <details style={{ alignSelf: 'flex-start' }}>
          <summary className="text-action-link t-label-sm" style={{ cursor: 'pointer', color: 'var(--on-surface-variant)' }}>
            <Flag size={14} aria-hidden="true" />
            <span>Report listing</span>
          </summary>
          <form action={submitContentReport} className="form-stack" style={{ marginTop: 'var(--space-sm)', maxWidth: 460 }}>
            <input type="hidden" name="targetType" value="organization" />
            <input type="hidden" name="targetId" value={orgData.id} />
            <input type="hidden" name="returnTo" value={`/organizations/${orgData.id}`} />
            <label className="field-group">
              <span className="field-label t-label-sm">Reason for report</span>
              <input
                name="reason"
                type="text"
                required
                minLength={3}
                maxLength={1000}
                placeholder="Describe inaccuracy or policy concern"
                className="input-control"
              />
            </label>
            <SubmitButton pendingLabel="Submitting…" className="btn btn-danger btn-sm">
              Submit report
            </SubmitButton>
          </form>
        </details>
      </section>

      <OrganizationProfileTabs
        posts={resolvedPosts}
        events={(eventsRes.data || []) as ProfileEvent[]}
        roster={rosterItems}
      />
    </AppShell>
  );
}
