'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { filterByQueryAndPredicate } from '@algorithms/search-filter';
import logoImg from '../../public/athelix-logo.png';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  ExternalLink,
  Flag,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ConfirmActionGroup } from '@/components/ConfirmActionGroup';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import type { PlatformControls } from '@/lib/platform-controls';
import {
  grantModeratorAction,
  resolveContentReportAction,
  reviewAthleteClaimAction,
  revokeModeratorAction,
  toggleMemberSuspension,
  toggleOrganizationSuspension,
  togglePlatformControl,
} from '@/app/admin/actions';
import { reviewOrganizationRequest } from '@/app/admin/organizations/actions';

export type AdminTab = 'controls' | 'queues' | 'directory' | 'admins' | 'audit';

export interface AdminOrgRow {
  id: string;
  name: string;
  slug: string;
  sport_or_game: string;
  organization_type: string;
  claim_status: string;
  is_listed: boolean;
  is_suspended: boolean;
  suspended_reason: string | null;
  suspended_at: string | null;
}

export interface AdminMemberRow {
  id: string;
  display_name: string | null;
  discipline: string | null;
  role: string | null;
  location: string | null;
  onboarding_completed: boolean;
  is_suspended: boolean;
  suspended_reason: string | null;
  suspended_at: string | null;
}

export interface AdminOrgRequestRow {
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
  created_at: string;
}

export interface AdminAthleteClaimRow {
  id: string;
  athlete_listing_id: string;
  athlete_name: string;
  athlete_sport: string;
  source_url: string | null;
  requester_id: string;
  requester_name: string | null;
  proof_url: string | null;
  note: string | null;
  created_at: string;
}

export interface AdminContentReportRow {
  id: string;
  reporter_id: string;
  reporter_name: string | null;
  target_type: string;
  target_id: string;
  reason: string;
  status: string;
  created_at: string;
}

export interface AdminAuditLogRow {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  reason: string;
  created_at: string;
}

export interface AdminRosterRow {
  user_id: string;
  role: 'main_admin' | 'moderator';
  display_name: string | null;
  discipline: string | null;
  member_role: string | null;
  granted_by_name: string | null;
  created_at: string;
}

const CONTROL_ITEMS: {
  key: keyof Pick<
    PlatformControls,
    'maintenance_mode' | 'signups_paused' | 'publishing_paused' | 'notifications_paused'
  >;
  title: string;
  description: string;
  activeLabel: string;
  inactiveLabel: string;
}[] = [
  {
    key: 'maintenance_mode',
    title: 'Maintenance & Read-Only Mode',
    description:
      'Blocks new sign-ups, post/event publishing, directory requests, and networking writes while keeping read access and admin recovery operational.',
    activeLabel: 'Read-only active',
    inactiveLabel: 'Normal writes',
  },
  {
    key: 'signups_paused',
    title: 'Pause New Sign-Ups',
    description:
      'Prevents new account registration on /signup while existing verified members can still sign in and manage settings.',
    activeLabel: 'Sign-ups paused',
    inactiveLabel: 'Sign-ups open',
  },
  {
    key: 'publishing_paused',
    title: 'Pause Posts & Events',
    description:
      'Blocks creation and edits of organization posts, events, roster announcements, and member posts at both app and database trigger layers.',
    activeLabel: 'Publishing paused',
    inactiveLabel: 'Publishing active',
  },
  {
    key: 'notifications_paused',
    title: 'Pause Notification Delivery',
    description:
      'Suppresses database creation of new event, roster, and networking notifications during incidents.',
    activeLabel: 'Notifications paused',
    inactiveLabel: 'Notifications active',
  },
];

function formatUtcTimestamp(iso: string | null | undefined) {
  if (!iso) return 'Unavailable';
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

export function AdminControlRoomClient({
  currentUserId,
  isMainAdmin,
  hierarchyMissing,
  controls,
  schemaError,
  savedNotice,
  errorMessage,
  mfaState,
  adminRoster,
  organizations,
  members,
  orgRequests,
  athleteClaims,
  openReports,
  auditLogs,
  initialQuery,
  initialTab,
}: {
  currentUserId: string;
  isMainAdmin: boolean;
  hierarchyMissing: boolean;
  controls: PlatformControls;
  schemaError: string | null;
  savedNotice: string | null;
  errorMessage: string | null;
  mfaState: {
    currentLevel: string;
    hasVerifiedFactor: boolean;
    enforced: boolean;
  };
  adminRoster: AdminRosterRow[];
  organizations: AdminOrgRow[];
  members: AdminMemberRow[];
  orgRequests: AdminOrgRequestRow[];
  athleteClaims: AdminAthleteClaimRow[];
  openReports: AdminContentReportRow[];
  auditLogs: AdminAuditLogRow[];
  initialQuery: string;
  initialTab?: AdminTab;
}) {
  const defaultTab: AdminTab =
    initialTab ??
    (openReports.length > 0 || orgRequests.length > 0 || athleteClaims.length > 0
      ? 'queues'
      : 'controls');

  const [directoryFilter, setDirectoryFilter] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'suspended' | 'active'>('all');
  const [activeTab, setActiveTab] = useState<AdminTab>(defaultTab);

  const adminUserIds = useMemo(() => new Set(adminRoster.map((a) => a.user_id)), [adminRoster]);
  const eligibleModeratorCandidates = useMemo(
    () =>
      members.filter(
        (m) => m.onboarding_completed && !m.is_suspended && !adminUserIds.has(m.id),
      ),
    [members, adminUserIds],
  );

  const filteredOrgs = useMemo(
    () =>
      filterByQueryAndPredicate(
        organizations,
        directoryFilter,
        (org) => [org.name, org.slug, org.sport_or_game],
        (org) =>
          (statusFilter !== 'suspended' || org.is_suspended) &&
          (statusFilter !== 'active' || !org.is_suspended),
      ),
    [directoryFilter, statusFilter, organizations],
  );

  const filteredMembers = useMemo(
    () =>
      filterByQueryAndPredicate(
        members,
        directoryFilter,
        (member) => [member.display_name, member.discipline, member.role, member.location],
        (member) =>
          (statusFilter !== 'suspended' || member.is_suspended) &&
          (statusFilter !== 'active' || !member.is_suspended),
      ),
    [directoryFilter, statusFilter, members],
  );

  const pausedCount = [
    controls.maintenance_mode,
    controls.signups_paused,
    controls.publishing_paused,
    controls.notifications_paused,
  ].filter(Boolean).length;

  const suspendedOrgCount = organizations.filter((org) => org.is_suspended).length;
  const suspendedMemberCount = members.filter((member) => member.is_suspended).length;
  const pendingQueueCount = orgRequests.length + athleteClaims.length;
  const mfaBlocked = mfaState.enforced && mfaState.currentLevel !== 'aal2';

  const savedLabel =
    savedNotice === 'control'
      ? 'Platform safety control updated and recorded in the audit log.'
      : savedNotice === 'organization'
        ? 'Organization status updated and recorded in the audit log.'
        : savedNotice === 'member'
          ? 'Member account status updated and recorded in the audit log.'
          : savedNotice === 'report'
            ? 'Content report reviewed and recorded in the audit log.'
            : savedNotice === 'athlete-claim'
              ? 'Athlete profile claim decision recorded.'
              : savedNotice === 'org-request'
                ? 'Organization request decision recorded.'
                : savedNotice === 'admin-granted'
                  ? 'Delegated moderator appointed and recorded in the audit log.'
                  : savedNotice === 'admin-revoked'
                    ? 'Delegated moderator access revoked and recorded in the audit log.'
                    : null;

  return (
    <div style={{ minHeight: '100svh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--surface-dim)' }}>
      <header className="admin-control-bar">
        <div className="admin-control-bar-inner">
          <div className="admin-brand-lockup">
            <Link href="/home" className="admin-logo-emblem" aria-label="AtheLix Home">
              <Image
                src={logoImg}
                alt="AtheLix"
                width={38}
                height={38}
                priority
                style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <span className="admin-logo-shield" aria-hidden="true">
                <ShieldAlert size={11} />
              </span>
            </Link>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <h1 className="t-title-md">AtheLix</h1>
                <span className="admin-crest-tag">Control Room</span>
              </div>
              <p className="t-label-sm text-muted">
                {isMainAdmin ? 'Main Administrator' : 'Delegated Moderator'} · Audited operations
              </p>
            </div>
          </div>

          <div className="admin-bar-actions">
            <Link href="/admin/organizations" className="btn btn-secondary btn-sm">
              Moderation Queue ({orgRequests.length})
            </Link>
            <Link href="/home" className="btn btn-primary btn-sm">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Exit to Community</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="admin-container">
        {schemaError && (
          <FeedbackBanner
            variant="error"
            title="Database migration required or query unavailable"
            message={schemaError}
          />
        )}

        {savedLabel && <FeedbackBanner variant="success" message={savedLabel} />}
        {errorMessage && <FeedbackBanner variant="error" message={errorMessage} />}

        {mfaBlocked ? (
          <FeedbackBanner
            variant="error"
            title="Administrator two-factor verification required"
            message="This workspace requires verified two-factor authentication. Enroll and verify your authenticator factor in Settings before making administrative changes."
          />
        ) : mfaState.currentLevel !== 'aal2' ? (
          <FeedbackBanner
            variant="info"
            title="Two-factor authentication recommended for Platform Admins"
            message={
              mfaState.hasVerifiedFactor
                ? 'You have an authenticator factor enrolled, and this session can be elevated with a verification code in Settings.'
                : 'No TOTP authenticator factor is active on your admin account yet. Enroll two-factor authentication in Settings to protect control room operations.'
            }
          />
        ) : null}

        <section aria-label="Real-time platform database signals" className="admin-signals-grid">
          <article className="surface-card admin-signal-card">
            <span className="t-label-sm text-muted">Active Safety Switches</span>
            <p className="admin-signal-value tabular-nums" style={{ color: pausedCount > 0 ? 'var(--error)' : 'var(--primary)' }}>
              {pausedCount} / 4 active
            </p>
            <p className="t-label-sm text-muted">
              {controls.updated_at
                ? `Updated ${formatUtcTimestamp(controls.updated_at)}`
                : 'Normal writes active (no overrides saved).'}
            </p>
          </article>

          <article className="surface-card admin-signal-card">
            <span className="t-label-sm text-muted">Verification Queues</span>
            <p className="admin-signal-value tabular-nums">{pendingQueueCount} pending</p>
            <p className="t-label-sm text-muted">
              {orgRequests.length} org claims/listings · {athleteClaims.length} athlete claims
            </p>
          </article>

          <article className="surface-card admin-signal-card">
            <span className="t-label-sm text-muted">Safety &amp; Suspensions</span>
            <p className="admin-signal-value tabular-nums">{openReports.length} open reports</p>
            <p className="t-label-sm text-muted">
              {suspendedOrgCount} suspended orgs · {suspendedMemberCount} suspended members
            </p>
          </article>

          <article className="surface-card admin-signal-card">
            <span className="t-label-sm text-muted">External Host &amp; DB Logs</span>
            <p className="admin-signal-value text-muted" style={{ fontSize: 20 }}>Unavailable in-app</p>
            <p className="t-label-sm text-muted">
              In-app controls cannot restore an unreachable host or database. Inspect live telemetry in{' '}
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="link-inline"
              >
                Supabase Dashboard <ExternalLink size={12} style={{ display: 'inline' }} aria-hidden="true" />
              </a>
              .
            </p>
          </article>
        </section>

        <nav className="tabs-row" role="tablist" aria-label="Admin workspace sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'queues'}
            className={`tab-btn ${activeTab === 'queues' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('queues')}
          >
            Queues &amp; Reports ({pendingQueueCount + openReports.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'controls'}
            className={`tab-btn ${activeTab === 'controls' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('controls')}
          >
            Safety Switches ({pausedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'directory'}
            className={`tab-btn ${activeTab === 'directory' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('directory')}
          >
            Orgs &amp; Members ({organizations.length + members.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'admins'}
            className={`tab-btn ${activeTab === 'admins' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('admins')}
          >
            Admin Access ({adminRoster.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            className={`tab-btn ${activeTab === 'audit' ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab('audit')}
          >
            Audit Log ({auditLogs.length})
          </button>
        </nav>

        {activeTab === 'controls' && (
          <section className="stack-lg" aria-label="Reversible service controls">
            <div className="surface-card card-pad stack-lg">
              <div className="page-header-row" style={{ alignItems: 'center' }}>
                <div style={{ flex: '1 1 320px' }}>
                  <h2 className="t-headline-md">Reversible Platform Switches</h2>
                  <p className="t-body-md text-muted" style={{ marginTop: 4 }}>
                    Every toggle takes effect server-side and at PostgreSQL RLS/trigger boundaries, and writes an entry to the immutable audit log.
                  </p>
                </div>
                <span className="pill pill-secondary">
                  <Lock size={14} aria-hidden="true" />
                  <span>MFA Level: {mfaState.currentLevel.toUpperCase()}</span>
                </span>
              </div>

              {!isMainAdmin && (
                <FeedbackBanner
                  variant="info"
                  title="Main Administrator exclusive controls"
                  message="Only the Main Administrator can enable or turn off global safety switches. You still have access to review queues, reports, and directory moderation."
                />
              )}

              <div className="network-split-grid">
                {CONTROL_ITEMS.map((item) => {
                  const isEnabled = Boolean(controls[item.key]);
                  const nextEnabled = !isEnabled;
                  const controlsDisabled =
                    !isMainAdmin || hierarchyMissing || mfaBlocked || Boolean(schemaError);

                  return (
                    <form
                      key={item.key}
                      action={togglePlatformControl}
                      className="inset-box inset-pad stack-md"
                    >
                      <input type="hidden" name="controlKey" value={item.key} />
                      <input type="hidden" name="enabled" value={nextEnabled ? 'true' : 'false'} />

                      <div className="page-header-row" style={{ alignItems: 'center' }}>
                        <h3 className="t-title-md">{item.title}</h3>
                        <span className={`pill ${isEnabled ? 'pill-error' : 'pill-primary-soft'}`}>
                          {isEnabled ? item.activeLabel : item.inactiveLabel}
                        </span>
                      </div>

                      <p className="t-body-md text-muted" style={{ fontSize: 13 }}>
                        {item.description}
                      </p>

                      <div className="field-group">
                        <label htmlFor={`reason-${item.key}`} className="field-label">
                          Audit reason (required)
                        </label>
                        <input
                          id={`reason-${item.key}`}
                          name="reason"
                          type="text"
                          required
                          minLength={3}
                          maxLength={500}
                          disabled={controlsDisabled}
                          placeholder={
                            isEnabled
                              ? 'e.g. Incident resolved; resuming normal operations'
                              : 'e.g. Investigating abuse spike / scheduled window'
                          }
                          className="input-control"
                        />
                      </div>

                      <ConfirmActionGroup
                        disabled={controlsDisabled}
                        options={[
                          {
                            id: 'toggle',
                            label: nextEnabled ? `Enable ${item.title}` : `Turn off ${item.title}`,
                            confirmLabel: nextEnabled ? 'Confirm Enable' : 'Confirm Disable',
                            pendingLabel: 'Updating…',
                            confirmMessage: nextEnabled
                              ? `Confirm enabling "${item.title}"? This immediately affects platform write traffic.`
                              : `Confirm turning off "${item.title}"? Normal activity will resume immediately.`,
                            variant: nextEnabled ? 'danger' : 'primary',
                          },
                        ]}
                      />
                    </form>
                  );
                })}
              </div>
            </div>

            <div className="network-split-grid">
              <article className="surface-card card-pad stack-md">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ShieldCheck size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <h2 className="t-title-md">Administrator MFA &amp; Role Separation</h2>
                </div>
                <p className="t-body-md text-muted">
                  Organization owners, admins, and editors can only publish content and manage members inside their own organization. They cannot access Platform Admin controls, verify listings, or override active player roster consent.
                </p>
                <p className="t-body-md text-muted">
                  Current session assurance: <strong>{mfaState.currentLevel.toUpperCase()}</strong>{' '}
                  {mfaState.enforced
                    ? '(required for control room actions)'
                    : '(recommended for admin accounts)'}
                  .
                </p>
                <div>
                  <Link href="/settings" className="btn btn-secondary btn-sm">
                    Manage Authenticator MFA in Settings
                  </Link>
                </div>
              </article>

              <article className="surface-card card-pad stack-md">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Database size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <h2 className="t-title-md">Hosting Maintenance &amp; Database Backups</h2>
                </div>
                <p className="t-body-md text-muted">
                  <strong>Hosting fallback:</strong> In-app maintenance switches rely on the Next.js server and Supabase database being reachable. During a hosting or database outage, activate a static maintenance response at your hosting provider or CDN layer.
                </p>
                <p className="t-body-md text-muted">
                  <strong>No in-app destructive restore:</strong> Database backups and Point-in-Time Recovery (PITR) must be executed only inside the protected Supabase Project Console after enabling maintenance or pausing traffic.
                </p>
                <div>
                  <a
                    href="https://supabase.com/dashboard"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    <span>Open Supabase Console</span>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </div>
              </article>
            </div>
          </section>
        )}

        {activeTab === 'queues' && (
          <section className="stack-xl" aria-label="Claims, organization requests, and content reports">
            <div className="surface-card card-pad stack-md">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Flag size={18} style={{ color: 'var(--error)' }} aria-hidden="true" />
                <h2 className="t-headline-md">Open Content Reports ({openReports.length})</h2>
              </div>

              {openReports.length === 0 ? (
                <p className="t-body-md text-muted">No open content reports right now.</p>
              ) : (
                <div className="stack-md">
                  {openReports.map((report) => (
                    <form
                      key={report.id}
                      action={resolveContentReportAction}
                      className="inset-box inset-pad stack-md"
                    >
                      <input type="hidden" name="reportId" value={report.id} />

                      <div className="page-header-row" style={{ alignItems: 'center' }}>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <span className="pill pill-error">{report.target_type}</span>
                          <span className="t-label-sm text-muted">
                            Target ID: <code>{report.target_id}</code>
                          </span>
                        </div>
                        <span className="t-label-sm text-muted">
                          Reported by {report.reporter_name ?? 'Member'} · {formatUtcTimestamp(report.created_at)}
                        </span>
                      </div>

                      <p className="t-body-md">{report.reason}</p>

                      <div className="field-group">
                        <label htmlFor={`report-note-${report.id}`} className="field-label">
                          Resolution reason (required for audit log)
                        </label>
                        <input
                          id={`report-note-${report.id}`}
                          name="note"
                          type="text"
                          required
                          minLength={3}
                          maxLength={500}
                          disabled={mfaBlocked}
                          placeholder="Explain action taken or why report is dismissed"
                          className="input-control"
                        />
                      </div>

                      <ConfirmActionGroup
                        disabled={mfaBlocked}
                        options={[
                          {
                            id: 'actioned',
                            label: 'Take Action (Archive / Suspend)',
                            confirmLabel: 'Confirm Enforcement',
                            pendingLabel: 'Enforcing…',
                            confirmMessage: `Confirm taking enforcement action on this ${report.target_type} report? Reported content may be archived or suspended.`,
                            name: 'decision',
                            value: 'actioned',
                            variant: 'danger',
                          },
                          {
                            id: 'dismissed',
                            label: 'Dismiss Report',
                            confirmLabel: 'Confirm Dismiss',
                            pendingLabel: 'Dismissing…',
                            confirmMessage: 'Confirm dismissing this report without taking enforcement action?',
                            name: 'decision',
                            value: 'dismissed',
                            variant: 'secondary',
                          },
                        ]}
                      />
                    </form>
                  ))}
                </div>
              )}
            </div>

            <div className="network-split-grid">
              <div className="surface-card card-pad stack-md">
                <div className="page-header-row" style={{ alignItems: 'center' }}>
                  <h2 className="t-headline-md">Organization Claims &amp; Requests ({orgRequests.length})</h2>
                  <Link href="/admin/organizations" className="link-inline t-label-sm">
                    Open dedicated moderation view
                  </Link>
                </div>

                {orgRequests.length === 0 ? (
                  <p className="t-body-md text-muted">
                    No pending organization claims or new listing requests.
                  </p>
                ) : (
                  <div className="stack-md">
                    {orgRequests.map((req) => (
                      <form
                        key={req.id}
                        action={reviewOrganizationRequest}
                        className="inset-box inset-pad stack-md"
                      >
                        <input type="hidden" name="requestId" value={req.id} />
                        <input type="hidden" name="returnTo" value="/admin" />

                        <div className="page-header-row" style={{ alignItems: 'center' }}>
                          <div>
                            <h3 className="t-title-md">{req.requested_name}</h3>
                            <p className="t-label-sm text-muted">
                              {req.organization_type} · /{req.requested_slug} · {req.sport_or_game}
                              {req.location ? ` · ${req.location}` : ''} · Requested by{' '}
                              {req.requester_name ?? 'Member'}
                            </p>
                          </div>
                          <span className="pill pill-highlight" style={{ flexShrink: 0 }}>
                            {req.request_kind === 'claim' ? 'Claim Request' : 'New Listing'}
                          </span>
                        </div>

                        {req.description && <p className="t-body-md">{req.description}</p>}
                        {req.requested_website_url && (
                          <p className="t-label-sm text-muted">
                            Official site:{' '}
                            <a
                              href={req.requested_website_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link-inline"
                            >
                              {req.requested_website_url}
                            </a>
                          </p>
                        )}
                        {req.evidence_note && (
                          <p className="t-body-md text-muted" style={{ fontSize: 13 }}>
                            Evidence: {req.evidence_note}
                          </p>
                        )}

                        <div className="field-group">
                          <label htmlFor={`org-req-note-${req.id}`} className="field-label">
                            Review note
                          </label>
                          <input
                            id={`org-req-note-${req.id}`}
                            name="note"
                            type="text"
                            maxLength={500}
                            disabled={mfaBlocked}
                            placeholder="Optional approval note or clear reason if declined"
                            className="input-control"
                          />
                        </div>

                        <ConfirmActionGroup
                          disabled={mfaBlocked}
                          options={[
                            {
                              id: 'yes',
                              label: 'Approve & Verify',
                              confirmLabel: 'Confirm Approval',
                              pendingLabel: 'Approving…',
                              confirmMessage: `Confirm approving "${req.requested_name}" as verified and assigning owner access?`,
                              name: 'approve',
                              value: 'yes',
                              variant: 'primary',
                            },
                            {
                              id: 'no',
                              label: 'Decline',
                              confirmLabel: 'Confirm Decline',
                              pendingLabel: 'Declining…',
                              confirmMessage: `Confirm declining "${req.requested_name}"?`,
                              name: 'approve',
                              value: 'no',
                              variant: 'danger',
                            },
                          ]}
                        />
                      </form>
                    ))}
                  </div>
                )}
              </div>

              <div className="surface-card card-pad stack-md">
                <h2 className="t-headline-md">Athlete Profile Claims ({athleteClaims.length})</h2>

                {athleteClaims.length === 0 ? (
                  <p className="t-body-md text-muted">No pending athlete profile claims.</p>
                ) : (
                  <div className="stack-md">
                    {athleteClaims.map((claim) => (
                      <form
                        key={claim.id}
                        action={reviewAthleteClaimAction}
                        className="inset-box inset-pad stack-md"
                      >
                        <input type="hidden" name="claimId" value={claim.id} />

                        <div className="page-header-row" style={{ alignItems: 'center' }}>
                          <div>
                            <h3 className="t-title-md">{claim.athlete_name}</h3>
                            <p className="t-label-sm text-muted">
                              {claim.athlete_sport} · Claimed by {claim.requester_name ?? 'Member'} ·{' '}
                              {formatUtcTimestamp(claim.created_at)}
                            </p>
                          </div>
                          <span className="pill pill-highlight">Pending verification</span>
                        </div>

                        {claim.source_url && (
                          <p className="t-label-sm text-muted">
                            Directory source:{' '}
                            <a href={claim.source_url} target="_blank" rel="noopener noreferrer" className="link-inline">
                              {claim.source_url}
                            </a>
                          </p>
                        )}
                        {claim.proof_url && (
                          <p className="t-label-sm text-muted">
                            Submitted proof:{' '}
                            <a href={claim.proof_url} target="_blank" rel="noopener noreferrer" className="link-inline">
                              {claim.proof_url}
                            </a>
                          </p>
                        )}
                        {claim.note && <p className="t-body-md">{claim.note}</p>}

                        <div className="field-group">
                          <label htmlFor={`athlete-claim-note-${claim.id}`} className="field-label">
                            Verification note
                          </label>
                          <input
                            id={`athlete-claim-note-${claim.id}`}
                            name="note"
                            type="text"
                            maxLength={500}
                            disabled={mfaBlocked}
                            placeholder="Optional verification note or rejection reason"
                            className="input-control"
                          />
                        </div>

                        <ConfirmActionGroup
                          disabled={mfaBlocked}
                          options={[
                            {
                              id: 'yes',
                              label: 'Approve Claim',
                              confirmLabel: 'Confirm Claim',
                              pendingLabel: 'Verifying…',
                              confirmMessage: `Confirm marking athlete listing "${claim.athlete_name}" as claimed by ${claim.requester_name ?? 'this member'}?`,
                              name: 'approve',
                              value: 'yes',
                              variant: 'primary',
                            },
                            {
                              id: 'no',
                              label: 'Decline',
                              confirmLabel: 'Confirm Decline',
                              pendingLabel: 'Declining…',
                              confirmMessage: `Confirm declining claim for "${claim.athlete_name}"?`,
                              name: 'approve',
                              value: 'no',
                              variant: 'danger',
                            },
                          ]}
                        />
                      </form>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'directory' && (
          <section className="stack-lg" aria-label="Organization and member suspension workflows">
            <div className="surface-card card-pad stack-lg">
              <div className="page-header-row" style={{ alignItems: 'center' }}>
                <div style={{ flex: '1 1 280px' }}>
                  <h2 className="t-headline-md">Directory &amp; Member Governance</h2>
                  <p className="t-body-md text-muted" style={{ fontSize: 13, marginTop: 4 }}>
                    Suspend or restore organizations and member accounts with an explicit audit reason. Email addresses are intentionally excluded.
                  </p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', flex: '1 1 320px', justifyContent: 'flex-end' }}>
                  <div className="tabs-row" role="group" aria-label="Status filter">
                    <button
                      type="button"
                      onClick={() => setStatusFilter('all')}
                      className={`tab-btn ${statusFilter === 'all' ? 'tab-btn-active' : ''}`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('active')}
                      className={`tab-btn ${statusFilter === 'active' ? 'tab-btn-active' : ''}`}
                    >
                      Active
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('suspended')}
                      className={`tab-btn ${statusFilter === 'suspended' ? 'tab-btn-active' : ''}`}
                    >
                      Suspended ({suspendedOrgCount + suspendedMemberCount})
                    </button>
                  </div>

                  <form
                    method="GET"
                    action="/admin"
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', flex: '1 1 260px', justifyContent: 'flex-end' }}
                  >
                    <input type="hidden" name="tab" value="directory" />
                    <div className="input-with-icon-wrap" style={{ flex: '1 1 200px', maxWidth: 280 }}>
                      <span className="input-icon-left" aria-hidden="true">
                        <Search size={16} />
                      </span>
                      <input
                        type="search"
                        name="q"
                        aria-label="Filter organizations and members"
                        value={directoryFilter}
                        onChange={(event) => setDirectoryFilter(event.target.value)}
                        placeholder="Search name, role, sport…"
                        className="input-control has-left-icon"
                      />
                    </div>
                    <button type="submit" className="btn btn-secondary btn-sm">
                      Search DB
                    </button>
                    {initialQuery && (
                      <Link
                        href="/admin?tab=directory"
                        onClick={() => setDirectoryFilter('')}
                        className="btn btn-ghost btn-sm"
                      >
                        Clear
                      </Link>
                    )}
                  </form>
                </div>
              </div>

              <div className="network-split-grid">
                <div className="stack-md">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Activity size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                    <h3 className="t-title-md">Organizations ({filteredOrgs.length})</h3>
                  </div>

                  {filteredOrgs.length === 0 ? (
                    <p className="t-body-md text-muted">No matching organizations.</p>
                  ) : (
                    filteredOrgs.map((org) => (
                      <form
                        key={org.id}
                        action={toggleOrganizationSuspension}
                        className="inset-box inset-pad stack-md"
                      >
                        <input type="hidden" name="organizationId" value={org.id} />
                        <input type="hidden" name="suspend" value={org.is_suspended ? 'false' : 'true'} />

                        <div className="page-header-row" style={{ alignItems: 'center' }}>
                          <div>
                            <Link href={`/organizations/${org.id}`} className="t-title-md link-inline">
                              {org.name}
                            </Link>
                            <p className="t-label-sm text-muted">
                              /{org.slug} · {org.organization_type} · {org.claim_status} · {org.sport_or_game}
                            </p>
                          </div>
                          <span className={`pill ${org.is_suspended ? 'pill-error' : 'pill-primary-soft'}`}>
                            {org.is_suspended ? 'Suspended' : 'Active'}
                          </span>
                        </div>

                        {org.is_suspended && org.suspended_reason && (
                          <p className="t-label-sm" style={{ color: 'var(--on-error-container)' }}>
                            Reason: {org.suspended_reason}
                          </p>
                        )}

                        <div className="stack-sm">
                          <label htmlFor={`org-reason-${org.id}`} className="field-label">
                            Audit reason
                          </label>
                          <input
                            id={`org-reason-${org.id}`}
                            type="text"
                            name="reason"
                            required
                            minLength={3}
                            maxLength={500}
                            disabled={mfaBlocked}
                            placeholder={org.is_suspended ? 'Reason to restore' : 'Reason to suspend'}
                            className="input-control"
                          />
                        </div>

                        <ConfirmActionGroup
                          disabled={mfaBlocked}
                          options={[
                            {
                              id: 'org-status',
                              label: org.is_suspended ? 'Restore Organization' : 'Suspend Organization',
                              confirmLabel: org.is_suspended ? 'Confirm Restore' : 'Confirm Suspend',
                              pendingLabel: 'Saving…',
                              confirmMessage: org.is_suspended
                                ? `Confirm restoring "${org.name}" to the public directory?`
                                : `Confirm suspending "${org.name}"? Its updates and publishing will be hidden until restored.`,
                              variant: org.is_suspended ? 'primary' : 'danger',
                            },
                          ]}
                        />
                      </form>
                    ))
                  )}
                </div>

                <div className="stack-md">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Users size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                    <h3 className="t-title-md">Members ({filteredMembers.length})</h3>
                  </div>

                  {filteredMembers.length === 0 ? (
                    <p className="t-body-md text-muted">No matching members.</p>
                  ) : (
                    filteredMembers.map((member) => {
                      const isSelf = member.id === currentUserId;
                      const isAdminAccount = adminUserIds.has(member.id);
                      const memberLabel = member.display_name || 'AtheLix Member';

                      return (
                        <form
                          key={member.id}
                          action={toggleMemberSuspension}
                          className="inset-box inset-pad stack-md"
                        >
                          <input type="hidden" name="memberId" value={member.id} />
                          <input type="hidden" name="suspend" value={member.is_suspended ? 'false' : 'true'} />

                          <div className="page-header-row" style={{ alignItems: 'center' }}>
                            <div>
                              <Link href={`/network/${member.id}`} className="t-title-md link-inline">
                                {memberLabel}
                              </Link>
                              <p className="t-label-sm text-muted">
                                {[member.role, member.discipline, member.location].filter(Boolean).join(' · ') || 'Community member'}
                              </p>
                            </div>
                            <span
                              className={`pill ${
                                member.is_suspended
                                  ? 'pill-error'
                                  : isAdminAccount
                                    ? 'pill-highlight'
                                    : 'pill-primary-soft'
                              }`}
                            >
                              {member.is_suspended
                                ? 'Suspended'
                                : isAdminAccount
                                  ? 'Admin Protected'
                                  : 'Active'}
                            </span>
                          </div>

                          {member.is_suspended && member.suspended_reason && (
                            <p className="t-label-sm" style={{ color: 'var(--on-error-container)' }}>
                              Reason: {member.suspended_reason}
                            </p>
                          )}

                          {isSelf ? (
                            <p className="t-label-sm text-muted">
                              Self-suspension is blocked to prevent administrator lockout.
                            </p>
                          ) : isAdminAccount ? (
                            <p className="t-label-sm text-muted">
                              Platform administrator accounts cannot be suspended here. Revoke a moderator role in Admin Access first.
                            </p>
                          ) : (
                            <>
                              <div className="stack-sm">
                                <label htmlFor={`member-reason-${member.id}`} className="field-label">
                                  Audit reason
                                </label>
                                <input
                                  id={`member-reason-${member.id}`}
                                  type="text"
                                  name="reason"
                                  required
                                  minLength={3}
                                  maxLength={500}
                                  disabled={mfaBlocked}
                                  placeholder={member.is_suspended ? 'Reason to restore' : 'Reason to suspend'}
                                  className="input-control"
                                />
                              </div>

                              <ConfirmActionGroup
                                disabled={mfaBlocked}
                                options={[
                                  {
                                    id: 'member-status',
                                    label: member.is_suspended ? 'Restore Member' : 'Suspend Member',
                                    confirmLabel: member.is_suspended ? 'Confirm Restore' : 'Confirm Suspend',
                                    pendingLabel: 'Saving…',
                                    confirmMessage: member.is_suspended
                                      ? `Confirm restoring account access for "${memberLabel}"?`
                                      : `Confirm suspending "${memberLabel}"? Community posting and networking will be blocked.`,
                                    variant: member.is_suspended ? 'primary' : 'danger',
                                  },
                                ]}
                              />
                            </>
                          )}
                        </form>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'admins' && (
          <section className="stack-lg" aria-label="Main Administrator and delegated moderator access">
            <div className="network-split-grid">
              <div className="surface-card card-pad stack-md">
                <div>
                  <h2 className="t-headline-md">Administrator Roster</h2>
                  <p className="t-body-md text-muted" style={{ marginTop: 4, fontSize: 13 }}>
                    Only one Main Administrator account can exist in PostgreSQL. Delegated moderators can review claims and reports, but cannot grant/revoke admins, change safety switches, or suspend the Main Administrator.
                  </p>
                </div>

                {adminRoster.length === 0 ? (
                  <p className="t-body-md text-muted">
                    Apply migration 202612080003_main_admin_hierarchy.sql to inspect the hierarchical admin roster.
                  </p>
                ) : (
                  <div className="stack-md">
                    {adminRoster.map((entry) => {
                      const isMainEntry = entry.role === 'main_admin';
                      const entryName = entry.display_name || 'Administrator';
                      return (
                        <div key={entry.user_id} className="inset-box inset-pad stack-md">
                          <div className="page-header-row" style={{ alignItems: 'center' }}>
                            <div>
                              <Link href={`/network/${entry.user_id}`} className="t-title-md link-inline">
                                {entryName}
                              </Link>
                              <p className="t-label-sm text-muted">
                                {[entry.member_role, entry.discipline].filter(Boolean).join(' · ') || 'Platform staff'}
                                {entry.granted_by_name ? ` · Appointed by ${entry.granted_by_name}` : ''}
                              </p>
                            </div>
                            <span className={`pill ${isMainEntry ? 'pill-error' : 'pill-highlight'}`}>
                              {isMainEntry ? 'Main Admin (Root)' : 'Delegated Moderator'}
                            </span>
                          </div>

                          <p className="t-label-sm text-muted">
                            Added {formatUtcTimestamp(entry.created_at)}
                          </p>

                          {!isMainEntry && isMainAdmin && !hierarchyMissing && (
                            <form action={revokeModeratorAction} className="stack-md">
                              <input type="hidden" name="memberId" value={entry.user_id} />
                              <div className="field-group">
                                <label htmlFor={`revoke-reason-${entry.user_id}`} className="field-label">
                                  Revocation reason
                                </label>
                                <input
                                  id={`revoke-reason-${entry.user_id}`}
                                  type="text"
                                  name="reason"
                                  required
                                  minLength={3}
                                  maxLength={500}
                                  disabled={mfaBlocked}
                                  placeholder="Audit reason to revoke moderator access"
                                  className="input-control"
                                />
                              </div>
                              <ConfirmActionGroup
                                disabled={mfaBlocked}
                                options={[
                                  {
                                    id: 'revoke',
                                    label: 'Revoke Moderator Access',
                                    confirmLabel: 'Confirm Revoke',
                                    pendingLabel: 'Revoking…',
                                    confirmMessage: `Confirm revoking delegated moderator access from "${entryName}"?`,
                                    variant: 'danger',
                                  },
                                ]}
                              />
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="surface-card card-pad stack-md">
                <div>
                  <h2 className="t-headline-md">Appoint Delegated Moderator</h2>
                  <p className="t-body-md text-muted" style={{ marginTop: 4, fontSize: 13 }}>
                    Choose whether to remain the sole administrator or delegate limited moderation privileges to trusted onboarded members.
                  </p>
                </div>

                {!isMainAdmin ? (
                  <FeedbackBanner
                    variant="info"
                    title="Restricted to Main Administrator"
                    message="Only the Main Administrator can appoint or remove delegated moderators."
                  />
                ) : hierarchyMissing ? (
                  <FeedbackBanner
                    variant="error"
                    title="Hierarchy migration required"
                    message="Run supabase/migrations/202612080003_main_admin_hierarchy.sql before appointing moderators."
                  />
                ) : eligibleModeratorCandidates.length === 0 ? (
                  <p className="t-body-md text-muted">
                    No other active, onboarded non-admin members are registered yet. New members appear here automatically once they verify their email and complete onboarding.
                  </p>
                ) : (
                  <form action={grantModeratorAction} className="stack-md">
                    <div className="field-group">
                      <label htmlFor="delegate-member-select" className="field-label">
                        Registered member
                      </label>
                      <select
                        id="delegate-member-select"
                        name="memberId"
                        required
                        disabled={mfaBlocked}
                        className="select-control"
                        defaultValue=""
                      >
                        <option value="" disabled>
                          Select a member to appoint as Moderator…
                        </option>
                        {eligibleModeratorCandidates.map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>
                            {candidate.display_name || 'AtheLix Member'}
                            {candidate.role ? ` · ${candidate.role}` : ''}
                            {candidate.discipline ? ` (${candidate.discipline})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field-group">
                      <label htmlFor="delegate-reason" className="field-label">
                        Appointment reason (logged in audit trail)
                      </label>
                      <input
                        id="delegate-reason"
                        name="reason"
                        type="text"
                        required
                        minLength={3}
                        maxLength={500}
                        disabled={mfaBlocked}
                        placeholder="e.g. Regional league claims reviewer"
                        className="input-control"
                      />
                    </div>

                    <p className="t-label-sm text-muted">
                      Delegated moderators can approve org/athlete claims, resolve reports, and suspend non-admin listings. They never receive Main Admin permissions.
                    </p>

                    <ConfirmActionGroup
                      disabled={mfaBlocked}
                      options={[
                        {
                          id: 'grant',
                          label: 'Grant Moderator Access',
                          confirmLabel: 'Confirm Appointment',
                          pendingLabel: 'Appointing…',
                          confirmMessage:
                            'Confirm granting delegated moderator access to the selected member? This grants review and suspension powers for non-admin accounts.',
                          variant: 'primary',
                        },
                      ]}
                    />
                  </form>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'audit' && (
          <section className="surface-card card-pad stack-md" aria-label="Immutable administrator audit log">
            <div className="page-header-row" style={{ alignItems: 'center' }}>
              <div>
                <h2 className="t-headline-md">Administrator Audit Log</h2>
                <p className="t-body-md text-muted" style={{ fontSize: 13 }}>
                  Append-only record of safety switches, suspensions, report resolutions, and claim reviews.
                </p>
              </div>
              <span className="pill pill-secondary">
                {auditLogs.length > 0 ? (
                  <>
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>Latest {auditLogs.length} entries</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>No audit entries yet</span>
                  </>
                )}
              </span>
            </div>

            {auditLogs.length === 0 ? (
              <p className="t-body-md text-muted">
                No platform administrator actions have been logged yet.
              </p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th scope="col">Timestamp</th>
                      <th scope="col">Actor</th>
                      <th scope="col">Action</th>
                      <th scope="col">Target</th>
                      <th scope="col">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="t-label-sm tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                          {formatUtcTimestamp(log.created_at)}
                        </td>
                        <td className="t-body-md">{log.actor_name ?? 'Platform Admin'}</td>
                        <td>
                          <span className="pill pill-secondary">{log.action}</span>
                        </td>
                        <td className="t-label-sm text-muted">
                          {log.target_type}
                          {log.target_id ? `: ${log.target_id}` : ''}
                        </td>
                        <td className="t-body-md">{log.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
