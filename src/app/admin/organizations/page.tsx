import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import {
  ModeratorQueueClient,
  type ModerationRequestRow,
} from '@/components/ModeratorQueueClient';
import { getShellContext } from '@/lib/app-shell';
import { createClient, getFastSessionUserId } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Moderation',
};

export const dynamic = 'force-dynamic';

export default async function ModeratorOrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<{ reviewed?: string; error?: string }>;
}) {
  const [params, preClient, fastUid] = await Promise.all([
    searchParams,
    createClient(),
    getFastSessionUserId(),
  ]);

  const [{ supabase, shell }, { data: requestsData, error: reqError }, aalResult] = await Promise.all([
    getShellContext({ requireOnboarded: true }),
    preClient && fastUid
      ? preClient
          .from('organization_requests')
          .select(
            'id,requester_id,request_kind,requested_name,requested_slug,sport_or_game,organization_type,description,location,requested_website_url,evidence_note,status,review_note,reviewed_at,created_at',
          )
          .in('status', ['pending', 'approved', 'rejected'])
          .order('created_at', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
    preClient && fastUid
      ? preClient.auth.mfa.getAuthenticatorAssuranceLevel()
      : Promise.resolve({ data: null }),
  ]);

  if (!shell.isAdmin) {
    redirect('/home');
  }

  const requesterIds = Array.from(new Set((requestsData ?? []).map((req) => req.requester_id)));
  const requesterMap = new Map<string, string>();
  if (requesterIds.length > 0) {
    const { data: requesters } = await supabase
      .from('profiles')
      .select('id,display_name,role')
      .in('id', requesterIds);
    for (const profile of requesters ?? []) {
      requesterMap.set(
        profile.id,
        profile.display_name
          ? `${profile.display_name}${profile.role ? ` (${profile.role})` : ''}`
          : 'Registered member',
      );
    }
  }

  const requests: ModerationRequestRow[] = (requestsData ?? []).map((req) => ({
    id: req.id,
    requester_id: req.requester_id,
    requester_name: requesterMap.get(req.requester_id) ?? null,
    request_kind: req.request_kind,
    requested_name: req.requested_name,
    requested_slug: req.requested_slug,
    sport_or_game: req.sport_or_game,
    organization_type: req.organization_type,
    description: req.description,
    location: req.location,
    requested_website_url: req.requested_website_url,
    evidence_note: req.evidence_note,
    status: req.status,
    review_note: req.review_note,
    reviewed_at: req.reviewed_at,
    created_at: req.created_at,
  }));

  const mfaBlocked =
    process.env.ADMIN_REQUIRE_MFA === 'true' && aalResult.data?.currentLevel !== 'aal2';

  const pendingCount = requests.filter((req) => req.status === 'pending').length;
  const claimCount = requests.filter((req) => req.status === 'pending' && req.request_kind === 'claim').length;
  const newListingCount = requests.filter((req) => req.status === 'pending' && req.request_kind !== 'claim').length;
  const reviewedCount = requests.filter((req) => req.status !== 'pending').length;

  const rightRail = (
    <div className="stack-lg">
      <section className="surface-card card-pad stack-md">
        <h2 className="t-title-md">Queue Summary</h2>
        <div className="stack-sm">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="t-label-sm text-muted">Pending review</span>
            <span className="pill pill-highlight tabular-nums">{pendingCount}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="t-label-sm text-muted">Organization claims</span>
            <span className="pill pill-secondary tabular-nums">{claimCount}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="t-label-sm text-muted">New listings</span>
            <span className="pill pill-secondary tabular-nums">{newListingCount}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="t-label-sm text-muted">Reviewed decisions</span>
            <span className="pill pill-primary-soft tabular-nums">{reviewedCount}</span>
          </div>
        </div>
        <p className="t-label-sm text-muted" style={{ paddingTop: 'var(--space-sm)', borderTop: '1px solid var(--outline)' }}>
          Verify official domain links and requester authorization before approving owner access.
        </p>
      </section>
    </div>
  );

  return (
    <AppShell shell={shell} active="moderation" mobileTitle="Moderation" rightRail={rightRail}>
      <div className="stack-xl">
        <header className="page-header-row">
          <div style={{ flex: '1 1 300px' }}>
            <span className="eyebrow">Platform Moderator</span>
            <h1 className="t-headline-editorial" style={{ marginTop: 6 }}>
              Organization claims &amp; listing review
            </h1>
            <p className="t-body-md text-muted" style={{ marginTop: 6, maxWidth: '62ch' }}>
              Verify official public links and claimant evidence before marking an organization verified and assigning owner access.
            </p>
          </div>
          <Link href="/admin" className="btn btn-secondary btn-sm">
            <ShieldAlert size={16} aria-hidden="true" />
            <span>Admin Control Room</span>
          </Link>
        </header>

        {params.reviewed === '1' && (
          <FeedbackBanner
            variant="success"
            message="Organization request reviewed and recorded in the audit log."
          />
        )}
        {params.error && <FeedbackBanner variant="error" message={params.error} />}
        {reqError && (
          <FeedbackBanner
            variant="error"
            message="Could not load claim metadata. Ensure the latest database migrations have been applied."
          />
        )}

        <ModeratorQueueClient requests={requests} mfaBlocked={mfaBlocked} />
      </div>
    </AppShell>
  );
}
