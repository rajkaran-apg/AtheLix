import Link from 'next/link';
import { ArrowLeft, Building2, Send } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { SubmitButton } from '@/components/SubmitButton';
import { getShellContext } from '@/lib/app-shell';
import { submitOrganizationRequest } from './actions';

export const dynamic = 'force-dynamic';

export default async function RequestOrganizationPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; submitted?: string }>;
}) {
  const { supabase, shell } = await getShellContext({ requireOnboarded: true });

  const [{ data: requests }, search] = await Promise.all([
    supabase
      .from('organization_requests')
      .select('id,requested_name,sport_or_game,status,review_note,created_at,request_kind')
      .eq('requester_id', shell.user.id)
      .order('created_at', { ascending: false })
      .limit(10),
    searchParams,
  ]);

  const maintenanceBlocked = shell.controls.maintenance_mode;

  return (
    <AppShell shell={shell} active="discover" mobileTitle="Request listing">
      <div>
        <Link href="/organizations" className="text-action-link">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Back to Explore directory</span>
        </Link>
      </div>

      <header className="page-head">
        <span className="pill pill-secondary" style={{ alignSelf: 'flex-start' }}>
          <Building2 size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <span>Bring your organization</span>
        </span>
        <h1 className="t-display">Request a listing</h1>
        <p className="t-body-md" style={{ color: 'var(--on-surface-variant)', maxWidth: '62ch' }}>
          Share your organization details. Moderators review every request; once approved, you become its verified owner and can publish updates and events.
        </p>
      </header>

      {maintenanceBlocked && (
        <FeedbackBanner
          variant="error"
          title="Submissions paused during maintenance"
          message="New organization requests are disabled while read-only maintenance mode is active."
        />
      )}
      {search.error && <FeedbackBanner variant="error" title="Could not submit request" message={search.error} />}
      {search.submitted && (
        <FeedbackBanner
          variant="success"
          title="Request submitted"
          message="Moderators will review your organization request. We will notify you in Notifications once a decision is made."
        />
      )}

      <section className="surface-card settings-section-card" style={{ maxWidth: 768 }}>
        <form action={submitOrganizationRequest} className="form-stack">
          <div className="form-grid-2">
            <label className="field-group">
              <span className="field-label">
                Organization or team name <span className="field-required">*</span>
              </span>
              <input
                name="name"
                type="text"
                maxLength={120}
                required
                placeholder="e.g. Central City Football Club"
                className="input-control"
              />
            </label>

            <label className="field-group">
              <span className="field-label">
                Organization type <span className="field-required">*</span>
              </span>
              <select name="organizationType" defaultValue="club" className="select-control">
                <option value="club">Private / Club</option>
                <option value="team">Team</option>
                <option value="league">League</option>
                <option value="government">Government / Public Body</option>
                <option value="esports">Esports</option>
              </select>
            </label>
          </div>

          <div className="form-grid-2">
            <label className="field-group">
              <span className="field-label">
                Sport or game <span className="field-required">*</span>
              </span>
              <input
                name="sportOrGame"
                type="text"
                maxLength={80}
                required
                placeholder="Football, VALORANT…"
                className="input-control"
              />
            </label>

            <label className="field-group">
              <span className="field-label">
                City or region <span className="field-optional">(optional)</span>
              </span>
              <input
                name="location"
                type="text"
                maxLength={100}
                placeholder="Bhopal, India"
                className="input-control"
              />
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">
              Official public website <span className="field-optional">(optional)</span>
            </span>
            <input
              name="websiteUrl"
              type="url"
              maxLength={300}
              placeholder="https://example.org"
              className="input-control"
            />
          </label>

          <label className="field-group">
            <span className="field-label">
              What should members know? <span className="field-optional">(optional)</span>
            </span>
            <textarea
              name="description"
              maxLength={1000}
              rows={4}
              placeholder="A short description of the team, club, or organization."
              className="textarea-control"
            />
          </label>

          <div className="submit-row">
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
              Approved requesters become verified organization owners
            </span>
            <SubmitButton pendingLabel="Submitting…" disabled={maintenanceBlocked} className="btn btn-primary">
              <span>Submit for review</span>
              <Send size={16} aria-hidden="true" />
            </SubmitButton>
          </div>
        </form>
      </section>

      {requests?.length ? (
        <section className="surface-card settings-section-card" style={{ maxWidth: 768 }}>
          <h2 className="t-headline-editorial">Your submitted requests</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
            {requests.map((request) => (
              <article key={request.id} className="inset-box consent-row">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="t-title-md">
                    {request.requested_name}
                    {request.request_kind === 'claim' ? ' (Claim)' : ''}
                  </span>
                  <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                    {request.sport_or_game} ·{' '}
                    {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(request.created_at))}
                  </span>
                  {request.review_note && (
                    <span className="t-body-md" style={{ color: 'var(--on-error-container)' }}>
                      Review note: {request.review_note}
                    </span>
                  )}
                </div>

                <span
                  role="status"
                  className={
                    request.status === 'approved'
                      ? 'pill pill-secondary'
                      : request.status === 'rejected'
                        ? 'pill pill-error'
                        : 'pill pill-highlight'
                  }
                >
                  {request.status}
                </span>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}
