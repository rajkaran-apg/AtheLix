'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { ConfirmActionGroup } from '@/components/ConfirmActionGroup';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { reviewOrganizationRequest } from '@/app/admin/organizations/actions';

export interface ModerationRequestRow {
  id: string;
  requester_id: string;
  requester_name: string | null;
  request_kind: string;
  requested_name: string;
  requested_slug: string;
  sport_or_game: string;
  organization_type: string;
  description: string | null;
  location: string | null;
  requested_website_url: string | null;
  evidence_note: string | null;
  status: string;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
}

type QueueFilter = 'pending' | 'claims' | 'new_listings' | 'reviewed';

function formatUtcDate(iso: string | null | undefined) {
  if (!iso) return 'Unknown date';
  try {
    return `${new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(iso))} UTC`;
  } catch {
    return iso;
  }
}

export function ModeratorQueueClient({
  requests,
  mfaBlocked,
}: {
  requests: ModerationRequestRow[];
  mfaBlocked: boolean;
}) {
  const [filter, setFilter] = useState<QueueFilter>('pending');
  const [query, setQuery] = useState('');

  const pendingRequests = useMemo(
    () => requests.filter((req) => req.status === 'pending'),
    [requests],
  );
  const claimRequests = useMemo(
    () => pendingRequests.filter((req) => req.request_kind === 'claim'),
    [pendingRequests],
  );
  const newListingRequests = useMemo(
    () => pendingRequests.filter((req) => req.request_kind !== 'claim'),
    [pendingRequests],
  );
  const reviewedRequests = useMemo(
    () => requests.filter((req) => req.status !== 'pending'),
    [requests],
  );

  const visibleRequests = useMemo(() => {
    const base =
      filter === 'claims'
        ? claimRequests
        : filter === 'new_listings'
          ? newListingRequests
          : filter === 'reviewed'
            ? reviewedRequests
            : pendingRequests;

    const clean = query.trim().toLowerCase();
    if (!clean) return base;

    return base.filter(
      (req) =>
        req.requested_name.toLowerCase().includes(clean) ||
        req.requested_slug.toLowerCase().includes(clean) ||
        req.sport_or_game.toLowerCase().includes(clean) ||
        (req.location ?? '').toLowerCase().includes(clean) ||
        (req.requester_name ?? '').toLowerCase().includes(clean),
    );
  }, [filter, query, pendingRequests, claimRequests, newListingRequests, reviewedRequests]);

  return (
    <div className="stack-lg">
      {mfaBlocked && (
        <FeedbackBanner
          variant="error"
          title="Administrator two-factor verification required"
          message="This workspace requires verified two-factor authentication. Enroll and verify your authenticator factor in Settings before approving or declining requests."
        />
      )}

      {/* Filter & Search Bar */}
      <section className="surface-card card-pad stack-md" aria-label="Moderation filters">
        <div className="page-header-row" style={{ alignItems: 'center' }}>
          <div className="tabs-row" role="tablist" aria-label="Queue filter tabs">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'pending'}
              onClick={() => setFilter('pending')}
              className={`tab-btn ${filter === 'pending' ? 'tab-btn-active' : ''}`}
            >
              All Pending ({pendingRequests.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'claims'}
              onClick={() => setFilter('claims')}
              className={`tab-btn ${filter === 'claims' ? 'tab-btn-active' : ''}`}
            >
              Claim Requests ({claimRequests.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'new_listings'}
              onClick={() => setFilter('new_listings')}
              className={`tab-btn ${filter === 'new_listings' ? 'tab-btn-active' : ''}`}
            >
              New Listings ({newListingRequests.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'reviewed'}
              onClick={() => setFilter('reviewed')}
              className={`tab-btn ${filter === 'reviewed' ? 'tab-btn-active' : ''}`}
            >
              Reviewed History ({reviewedRequests.length})
            </button>
          </div>

          <div className="input-with-icon-wrap" style={{ flex: '1 1 240px', maxWidth: 340 }}>
            <span className="input-icon-left" aria-hidden="true">
              <Search size={16} />
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Filter organization requests"
              placeholder="Search org, sport, or requester…"
              className="input-control has-left-icon"
            />
          </div>
        </div>
      </section>

      {/* Queue List / Empty State */}
      {visibleRequests.length === 0 ? (
        <section className="surface-card empty-state-card">
          <div className="icon-circle">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <div className="stack-sm">
            <h2 className="t-headline-md">
              {query.trim()
                ? 'No matching organization requests'
                : filter === 'reviewed'
                  ? 'No reviewed requests yet'
                  : 'Queue is clear'}
            </h2>
            <p className="t-body-md text-muted" style={{ maxWidth: '54ch' }}>
              {query.trim()
                ? 'Try clearing your search term or switching queue filters.'
                : filter === 'reviewed'
                  ? 'Approved and declined organization reviews will appear here with timestamps and notes.'
                  : 'There are no pending organization listing requests or claim verifications waiting in this view.'}
            </p>
          </div>
          {query.trim() && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="btn btn-secondary btn-sm"
            >
              Clear search
            </button>
          )}
        </section>
      ) : (
        <div className="stack-lg">
          {visibleRequests.map((req) => {
            const isPending = req.status === 'pending';
            const isApproved = req.status === 'approved';
            const requesterLabel = req.requester_name ?? 'Registered member';

            return (
              <article key={req.id} className="surface-card card-pad stack-md">
                <div className="page-header-row">
                  <div className="stack-sm" style={{ flex: '1 1 280px' }}>
                    <h2 className="t-headline-md">{req.requested_name}</h2>

                    <p className="t-label-sm text-muted">
                      {req.organization_type} · {req.sport_or_game} · /{req.requested_slug}
                      {req.location ? ` · ${req.location}` : ''} · Requested by {requesterLabel} ·{' '}
                      {formatUtcDate(req.created_at)}
                    </p>
                  </div>

                  {isPending ? (
                    <span className="pill pill-highlight" style={{ flexShrink: 0 }}>
                      {req.request_kind === 'claim' ? 'Claim Request' : 'New Listing'}
                    </span>
                  ) : (
                    <span className={`pill ${isApproved ? 'pill-primary-soft' : 'pill-error'}`} style={{ flexShrink: 0 }}>
                      {isApproved ? (
                        <CheckCircle2 size={13} aria-hidden="true" />
                      ) : (
                        <XCircle size={13} aria-hidden="true" />
                      )}
                      <span>{isApproved ? 'Approved' : 'Declined'}</span>
                    </span>
                  )}
                </div>

                {req.description && <p className="t-body-md">{req.description}</p>}

                {req.requested_website_url && (
                  <p className="t-body-md text-muted" style={{ fontSize: 13 }}>
                    Official website:{' '}
                    <a
                      href={req.requested_website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-inline"
                    >
                      {req.requested_website_url}{' '}
                      <ExternalLink size={12} style={{ display: 'inline' }} aria-hidden="true" />
                    </a>
                  </p>
                )}

                {req.evidence_note && (
                  <div className="inset-box inset-pad stack-sm">
                    <span className="t-label-sm text-muted">Claimant / official evidence</span>
                    <p className="t-body-md">{req.evidence_note}</p>
                  </div>
                )}

                {isPending ? (
                  <form action={reviewOrganizationRequest} className="stack-md">
                    <input type="hidden" name="requestId" value={req.id} />
                    <input type="hidden" name="returnTo" value="/admin/organizations" />

                    <div className="field-group">
                      <label htmlFor={`review-note-${req.id}`} className="field-label">
                        Review &amp; audit note <span className="field-optional">(optional on approval, helpful when declining)</span>
                      </label>
                      <input
                        id={`review-note-${req.id}`}
                        name="note"
                        type="text"
                        maxLength={500}
                        disabled={mfaBlocked}
                        placeholder="Verification details or reason for decision"
                        className="input-control"
                      />
                    </div>

                    <ConfirmActionGroup
                      disabled={mfaBlocked}
                      options={[
                        {
                          id: 'approve',
                          label: 'Approve & Verify',
                          confirmLabel: 'Confirm Approval',
                          pendingLabel: 'Approving…',
                          confirmMessage: `Confirm approving "${req.requested_name}"? This verifies the organization listing and grants owner access to ${requesterLabel}.`,
                          name: 'approve',
                          value: 'yes',
                          variant: 'primary',
                        },
                        {
                          id: 'decline',
                          label: 'Decline Request',
                          confirmLabel: 'Confirm Decline',
                          pendingLabel: 'Declining…',
                          confirmMessage: `Confirm declining "${req.requested_name}"? The requester will be notified and this decision will be logged.`,
                          name: 'approve',
                          value: 'no',
                          variant: 'danger',
                        },
                      ]}
                    />
                  </form>
                ) : (
                  <div className="inset-box inset-pad stack-sm">
                    <span className="t-label-sm text-muted">
                      Reviewed {formatUtcDate(req.reviewed_at)}
                    </span>
                    <p className="t-body-md">
                      {req.review_note || 'No additional moderator note recorded.'}
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
