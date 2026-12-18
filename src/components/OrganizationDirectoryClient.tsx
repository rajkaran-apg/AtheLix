'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { collectSortedUniqueLabels } from '@algorithms/hash-lookup';
import { filterByQueryAndPredicate } from '@algorithms/search-filter';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Globe,
  HelpCircle,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';
import { followOrganization, unfollowOrganization } from '@/app/home/actions';
import {
  cancelConnectionRequest,
  sendConnectionRequest,
} from '@/app/network/actions';
import {
  submitAthleteClaim,
  submitOrganizationClaim,
  submitOrganizationRequest,
} from '@/app/organizations/request/actions';

export type OrgType = 'government' | 'club' | 'league' | 'team' | 'esports';
export type ClaimStatus = 'unclaimed' | 'claimed' | 'verified';

export type DirectoryOrg = {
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
};

export type DirectoryMember = {
  id: string;
  display_name: string;
  discipline: string | null;
  role: string | null;
  location: string | null;
  bio: string | null;
  allow_networking_requests: boolean;
  connectionStatus: 'none' | 'pending_outgoing' | 'pending_incoming' | 'accepted';
  connectionId?: string;
};

export type UnclaimedAthleteListing = {
  id: string;
  display_name: string;
  sport_or_game: string;
  role_summary: string;
  affiliation: string | null;
  location: string | null;
  summary: string | null;
  source_url: string;
  last_verified_at: string;
};

const ORG_TYPE_LABELS: Record<OrgType, string> = {
  government: 'Government / Public Body',
  club: 'Private / Club',
  league: 'League',
  team: 'Team',
  esports: 'Esports',
};

const PAGE_SIZE = 10;

export function OrganizationDirectoryClient({
  organizations,
  followedIds,
  members,
  athleteListings,
  initialTab,
  initialQuery = '',
}: {
  organizations: DirectoryOrg[];
  followedIds: string[];
  members: DirectoryMember[];
  athleteListings: UnclaimedAthleteListing[];
  initialTab: 'orgs' | 'people';
  initialQuery?: string;
}) {
  const [directoryTab, setDirectoryTab] = useState<'orgs' | 'people'>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [selectedSport, setSelectedSport] = useState<string>('all');
  const [selectedOrgType, setSelectedOrgType] = useState<'all' | OrgType>('all');
  const [showRequestPanel, setShowRequestPanel] = useState(false);
  const [claimingOrg, setClaimingOrg] = useState<DirectoryOrg | null>(null);
  const [claimingAthlete, setClaimingAthlete] = useState<UnclaimedAthleteListing | null>(null);
  const [copiedAthleteId, setCopiedAthleteId] = useState<string | null>(null);
  const [orgVisibleCount, setOrgVisibleCount] = useState(PAGE_SIZE);
  const [peopleVisibleCount, setPeopleVisibleCount] = useState(PAGE_SIZE);

  const followedSet = useMemo(() => new Set(followedIds), [followedIds]);

  const sportOptions = useMemo(
    () =>
      collectSortedUniqueLabels<
        DirectoryOrg | DirectoryMember | UnclaimedAthleteListing
      >(
        [organizations, members, athleteListings],
        (item) => ('sport_or_game' in item ? item.sport_or_game : item.discipline),
      ),
    [organizations, members, athleteListings],
  );

  const filteredOrgs = useMemo(
    () =>
      filterByQueryAndPredicate(
        organizations,
        query,
        (org) => [
          org.name,
          org.sport_or_game,
          org.location,
          org.website_url,
          org.description,
        ],
        (org) =>
          (selectedOrgType === 'all' || org.organization_type === selectedOrgType) &&
          (selectedSport === 'all' || org.sport_or_game === selectedSport),
      ),
    [organizations, query, selectedOrgType, selectedSport],
  );

  const filteredMembers = useMemo(
    () =>
      filterByQueryAndPredicate(
        members,
        query,
        (m) => [m.display_name, m.discipline, m.role, m.location, m.bio],
        (m) => selectedSport === 'all' || m.discipline === selectedSport,
      ),
    [members, query, selectedSport],
  );

  const filteredAthletes = useMemo(
    () =>
      filterByQueryAndPredicate(
        athleteListings,
        query,
        (a) => [a.display_name, a.sport_or_game, a.role_summary, a.affiliation],
        (a) => selectedSport === 'all' || a.sport_or_game === selectedSport,
      ),
    [athleteListings, query, selectedSport],
  );

  async function handleCopyInvite(athlete: UnclaimedAthleteListing) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const inviteText = `Join AtheLix to claim your public profile listing (${athlete.display_name}): ${origin}/signup`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(inviteText);
      }
      setCopiedAthleteId(athlete.id);
      setTimeout(() => setCopiedAthleteId((prev) => (prev === athlete.id ? null : prev)), 3000);
    } catch {
      setCopiedAthleteId(athlete.id);
    }
  }

  return (
    <>
      <header className="page-head-row">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
          <h1 className="t-display">Explore AtheLix</h1>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            Search verified and public organizations by sport or type, and discover registered members or unclaimed public athlete listings.
          </p>
        </div>

        <button
          type="button"
          aria-expanded={showRequestPanel}
          onClick={() => setShowRequestPanel((prev) => !prev)}
          className="btn btn-secondary"
        >
          <Building2 size={18} aria-hidden="true" />
          <span>Request a listing</span>
        </button>
      </header>

      {/* Directory Switcher: Organizations vs People Directory */}
      <div className="org-tabs-bar">
        <div className="tab-row" role="tablist" aria-label="Explore directory type">
          <button
            type="button"
            role="tab"
            aria-selected={directoryTab === 'orgs'}
            onClick={() => setDirectoryTab('orgs')}
            className={`tab-pill ${directoryTab === 'orgs' ? 'is-active' : ''}`}
          >
            <Users size={16} aria-hidden="true" />
            <span>Organizations ({organizations.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={directoryTab === 'people'}
            onClick={() => setDirectoryTab('people')}
            className={`tab-pill ${directoryTab === 'people' ? 'is-active' : ''}`}
          >
            <Search size={16} aria-hidden="true" />
            <span>People Directory ({members.length + athleteListings.length})</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <section className="surface-card filter-panel" aria-label="Search and filter directory">
        <div className="filter-bar-row">
          <form method="GET" action="/organizations" className="field-group">
            <input type="hidden" name="tab" value={directoryTab} />
            <span className="field-label">Search directory</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-xs)', alignItems: 'center' }}>
              <div className="input-with-icon-wrap" style={{ flex: '1 1 220px' }}>
                <span className="input-icon-left" aria-hidden="true">
                  <Search size={18} />
                </span>
                <input
                  type="search"
                  name="q"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name, sport, game, or website"
                  className="input-control has-left-icon"
                />
              </div>
              <button type="submit" className="btn btn-secondary btn-sm">
                Search all
              </button>
              {initialQuery && (
                <Link
                  href={`/organizations?tab=${directoryTab}`}
                  onClick={() => setQuery('')}
                  className="btn btn-ghost btn-sm"
                >
                  Clear
                </Link>
              )}
            </div>
          </form>

          <label className="field-group">
            <span className="field-label">Sport or game</span>
            <select
              value={selectedSport}
              onChange={(e) => setSelectedSport(e.target.value)}
              className="select-control"
            >
              <option value="all">All sports &amp; esports</option>
              {sportOptions.map((sport) => (
                <option key={sport} value={sport}>
                  {sport}
                </option>
              ))}
            </select>
          </label>
        </div>

        {directoryTab === 'orgs' && (
          <div className="tab-row" role="group" aria-label="Filter by organization type">
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)', marginRight: 4 }}>
              Organization type:
            </span>
            <button
              type="button"
              onClick={() => setSelectedOrgType('all')}
              className={`tab-pill ${selectedOrgType === 'all' ? 'is-active' : ''}`}
            >
              All types
            </button>
            {(Object.keys(ORG_TYPE_LABELS) as OrgType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedOrgType(type)}
                className={`tab-pill ${selectedOrgType === type ? 'is-active' : ''}`}
              >
                {ORG_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Expandable Request a Listing Panel */}
      {showRequestPanel && (
        <section
          aria-label="Request an organization listing"
          className="surface-card"
          style={{
            padding: 'var(--space-xl)',
            borderColor: 'var(--primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-lg)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 'var(--space-md)',
              paddingBottom: 'var(--space-md)',
              borderBottom: '1px solid var(--outline)',
            }}
          >
            <div>
              <h2 className="t-headline-editorial">Request an organization listing</h2>
              <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                Moderators review new organization requests before listing them in the directory.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowRequestPanel(false)}
              aria-label="Close listing request form"
              className="theme-toggle-icon"
              style={{ borderRadius: 'var(--radius-default)' }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form action={submitOrganizationRequest} className="form-stack">
            <div className="form-grid-3">
              <label className="field-group">
                <span className="field-label">
                  Organization name <span className="field-required">*</span>
                </span>
                <input
                  name="name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="Official team or club name"
                  className="input-control"
                />
              </label>

              <label className="field-group">
                <span className="field-label">
                  Sport or game <span className="field-required">*</span>
                </span>
                <input
                  name="sportOrGame"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  placeholder="Primary sport or game"
                  className="input-control"
                />
              </label>

              <label className="field-group">
                <span className="field-label">
                  Organization type <span className="field-required">*</span>
                </span>
                <select name="organizationType" defaultValue="club" className="select-control">
                  {(Object.keys(ORG_TYPE_LABELS) as OrgType[]).map((type) => (
                    <option key={type} value={type}>
                      {ORG_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-grid-2">
              <label className="field-group">
                <span className="field-label">
                  Public website <span className="field-optional">(optional)</span>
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
                  Location <span className="field-optional">(optional)</span>
                </span>
                <input
                  name="location"
                  type="text"
                  maxLength={100}
                  placeholder="City, region, or online"
                  className="input-control"
                />
              </label>
            </div>

            <label className="field-group">
              <span className="field-label">
                Description <span className="field-optional">(optional)</span>
              </span>
              <textarea
                name="description"
                rows={2}
                maxLength={1000}
                placeholder="A short summary of the team, club, or organization."
                className="textarea-control"
              />
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
              <Link href="/organizations/request" className="text-action-link t-label-sm">
                View your submitted requests
              </Link>
              <SubmitButton pendingLabel="Submitting…" className="btn btn-primary">
                Submit listing request
              </SubmitButton>
            </div>
          </form>
        </section>
      )}

      {/* Claim Organization Modal/Panel */}
      {claimingOrg && (
        <section
          aria-label={`Claim ${claimingOrg.name}`}
          className="surface-card"
          style={{
            padding: 'var(--space-xl)',
            borderColor: 'var(--primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-lg)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
            <div>
              <h2 className="t-headline-editorial">Claim listing: {claimingOrg.name}</h2>
              <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                Submit official verification details for moderator review. Approved requesters become the verified owner of this organization.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setClaimingOrg(null)}
              aria-label="Close claim form"
              className="theme-toggle-icon"
              style={{ borderRadius: 'var(--radius-default)' }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form action={submitOrganizationClaim} className="form-stack">
            <input type="hidden" name="organizationId" value={claimingOrg.id} />
            <label className="field-group">
              <span className="field-label">
                Official website or verification link <span className="field-optional">(optional)</span>
              </span>
              <input
                name="websiteUrl"
                type="url"
                defaultValue={claimingOrg.website_url || ''}
                placeholder="https://official-organization-domain.org"
                className="input-control"
              />
            </label>
            <label className="field-group">
              <span className="field-label">
                Your role &amp; verification note <span className="field-required">*</span>
              </span>
              <textarea
                name="evidenceNote"
                required
                minLength={5}
                maxLength={1000}
                rows={3}
                placeholder="Explain your official role and how moderators can verify your authorization."
                className="textarea-control"
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-sm)' }}>
              <button type="button" onClick={() => setClaimingOrg(null)} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <SubmitButton pendingLabel="Submitting claim…" className="btn btn-primary btn-sm">
                Submit claim for review
              </SubmitButton>
            </div>
          </form>
        </section>
      )}

      {/* Claim Athlete Profile Panel */}
      {claimingAthlete && (
        <section
          aria-label={`Claim athlete profile ${claimingAthlete.display_name}`}
          className="surface-card"
          style={{
            padding: 'var(--space-xl)',
            borderColor: 'var(--primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-lg)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
            <div>
              <h2 className="t-headline-editorial">Claim public profile: {claimingAthlete.display_name}</h2>
              <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                Only the athlete or authorized representative should submit a claim. Platform moderators review claims before linking the record.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setClaimingAthlete(null)}
              aria-label="Close athlete claim form"
              className="theme-toggle-icon"
              style={{ borderRadius: 'var(--radius-default)' }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form action={submitAthleteClaim} className="form-stack">
            <input type="hidden" name="athleteListingId" value={claimingAthlete.id} />
            <label className="field-group">
              <span className="field-label">
                Verification URL <span className="field-optional">(optional)</span>
              </span>
              <input
                name="proofUrl"
                type="url"
                placeholder="Link to official federation profile or social verification"
                className="input-control"
              />
            </label>
            <label className="field-group">
              <span className="field-label">
                Verification details <span className="field-required">*</span>
              </span>
              <textarea
                name="note"
                required
                minLength={5}
                maxLength={1000}
                rows={3}
                placeholder="Provide details so platform moderators can verify identity."
                className="textarea-control"
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-sm)' }}>
              <button type="button" onClick={() => setClaimingAthlete(null)} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <SubmitButton pendingLabel="Submitting…" className="btn btn-primary btn-sm">
                Submit profile claim
              </SubmitButton>
            </div>
          </form>
        </section>
      )}

      {/* TAB 1: Organizations Directory */}
      {directoryTab === 'orgs' && (
        <>
          {organizations.length === 0 ? (
            <section className="surface-card empty-state-card">
              <div className="icon-circle">
                <Compass size={24} aria-hidden="true" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                <h2 className="t-headline-md">No organizations have been listed yet</h2>
                <p className="t-body-md" style={{ color: 'var(--on-surface-variant)', maxWidth: '56ch' }}>
                  When organizations are listed or verified, they will appear here. Represent one? Request a listing and our team will review it.
                </p>
              </div>
              <Link href="/organizations/request" className="btn btn-primary">
                Request a listing
              </Link>
            </section>
          ) : filteredOrgs.length === 0 ? (
            <section className="surface-card empty-state-card">
              <div className="icon-circle">
                <Search size={24} aria-hidden="true" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                <h2 className="t-headline-md">No organizations match your filter</h2>
                <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                  Reset your search or organization type filters to view all listed organizations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedSport('all');
                  setSelectedOrgType('all');
                }}
                className="btn btn-secondary"
              >
                Clear filters
              </button>
            </section>
          ) : (
            <>
              <section aria-label="Listed organizations" className="org-cards-grid">
                {filteredOrgs.slice(0, orgVisibleCount).map((org) => {
                  const isFollowing = followedSet.has(org.id);
                  const displayUrl = org.website_url || org.source_url;

                  return (
                    <article key={org.id} className="surface-card org-directory-card">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
                        <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <Link
                              href={`/organizations/${org.id}`}
                              className="t-title-md text-action-link"
                              style={{ color: 'var(--on-surface)', padding: 0 }}
                            >
                              {org.name}
                            </Link>
                            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                              {org.sport_or_game} · {ORG_TYPE_LABELS[org.organization_type] || org.organization_type}
                              {org.location ? ` · ${org.location}` : ''}
                            </span>
                          </div>

                          <ClaimBadge status={org.claim_status} />
                        </header>

                        {displayUrl && (
                          <a
                            href={displayUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-action-link t-label-sm"
                            style={{ padding: 0, alignSelf: 'flex-start' }}
                          >
                            <Globe size={15} aria-hidden="true" />
                            <span>{displayUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
                            <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        )}

                        <p className="t-body-md" style={{ color: 'var(--on-surface)' }}>
                          {org.description || 'Public organization directory listing.'}
                        </p>

                        {org.last_verified_at && (
                          <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                            Source checked {formatShortDate(org.last_verified_at)}
                            {org.claim_status === 'unclaimed' ? ' · Public directory record only' : ''}
                          </span>
                        )}
                      </div>

                      <footer className="feed-card-footer">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
                          <Link href={`/organizations/${org.id}`} className="text-action-link">
                            View profile
                          </Link>
                          {org.claim_status === 'unclaimed' && (
                            <button
                              type="button"
                              onClick={() => setClaimingOrg(org)}
                              className="text-action-link t-label-sm"
                            >
                              <ShieldCheck size={15} aria-hidden="true" />
                              <span>Claim</span>
                            </button>
                          )}
                        </div>

                        {isFollowing ? (
                          <form action={unfollowOrganization}>
                            <input type="hidden" name="organizationId" value={org.id} />
                            <input type="hidden" name="returnTo" value="/organizations" />
                            <SubmitButton pendingLabel="Updating…" className="btn btn-danger btn-sm">
                              <UserMinus size={16} aria-hidden="true" />
                              <span>Unfollow</span>
                            </SubmitButton>
                          </form>
                        ) : (
                          <form action={followOrganization}>
                            <input type="hidden" name="organizationId" value={org.id} />
                            <input type="hidden" name="returnTo" value="/organizations" />
                            <SubmitButton pendingLabel="Following…" className="btn btn-primary btn-sm">
                              <Plus size={16} aria-hidden="true" />
                              <span>Follow</span>
                            </SubmitButton>
                          </form>
                        )}
                      </footer>
                    </article>
                  );
                })}
              </section>

              {filteredOrgs.length > orgVisibleCount && (
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setOrgVisibleCount((c) => c + PAGE_SIZE)}
                    className="btn btn-secondary"
                  >
                    Show more organizations ({filteredOrgs.length - orgVisibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* TAB 2: People Directory (Registered Members vs Unclaimed Athlete Listings) */}
      {directoryTab === 'people' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xl)' }}>
          {/* Section A: Registered AtheLix Members */}
          <section aria-label="Registered AtheLix members" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
              <h2 className="t-headline-editorial">Registered AtheLix members</h2>
              <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                Opted into directory
              </span>
            </div>

            {filteredMembers.length > 0 ? (
              <>
                <div className="org-cards-grid">
                  {filteredMembers.slice(0, peopleVisibleCount).map((member) => (
                    <article key={member.id} className="surface-card org-directory-card">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
                        <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <Link
                              href={`/network/${member.id}`}
                              className="t-title-md text-action-link"
                              style={{ color: 'var(--on-surface)', padding: 0 }}
                            >
                              {member.display_name}
                            </Link>
                            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                              {[member.role, member.discipline, member.location].filter(Boolean).join(' · ')}
                            </span>
                          </div>

                          <span className="pill pill-primary-soft">
                            <UserCheck size={14} aria-hidden="true" />
                            <span>Registered</span>
                          </span>
                        </header>

                        <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                          {member.bio || 'Registered AtheLix community member.'}
                        </p>
                      </div>

                      <footer className="feed-card-footer">
                        <Link href={`/network/${member.id}`} className="text-action-link">
                          View profile
                        </Link>

                        {member.connectionStatus === 'accepted' ? (
                          <span className="pill pill-secondary">
                            <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                            <span>Connected</span>
                          </span>
                        ) : member.connectionStatus === 'pending_outgoing' && member.connectionId ? (
                          <form action={cancelConnectionRequest}>
                            <input type="hidden" name="connectionId" value={member.connectionId} />
                            <input type="hidden" name="returnTo" value="/organizations?tab=people" />
                            <SubmitButton pendingLabel="Cancelling…" className="btn btn-secondary btn-sm">
                              <Clock size={16} aria-hidden="true" />
                              <span>Cancel request</span>
                            </SubmitButton>
                          </form>
                        ) : member.connectionStatus === 'pending_incoming' ? (
                          <Link href="/network" className="btn btn-secondary btn-sm">
                            Respond in Network
                          </Link>
                        ) : !member.allow_networking_requests ? (
                          <span className="pill">Requests paused</span>
                        ) : (
                          <form action={sendConnectionRequest}>
                            <input type="hidden" name="recipientId" value={member.id} />
                            <input type="hidden" name="returnTo" value="/organizations?tab=people" />
                            <SubmitButton pendingLabel="Sending…" className="btn btn-primary btn-sm">
                              <UserPlus size={16} aria-hidden="true" />
                              <span>Start Networking</span>
                            </SubmitButton>
                          </form>
                        )}
                      </footer>
                    </article>
                  ))}
                </div>

                {filteredMembers.length > peopleVisibleCount && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setPeopleVisibleCount((c) => c + PAGE_SIZE)}
                      className="btn btn-secondary"
                    >
                      Show more members ({filteredMembers.length - peopleVisibleCount} remaining)
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="surface-card empty-state-card">
                <Users size={24} style={{ color: 'var(--on-surface-variant)' }} aria-hidden="true" />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <h3 className="t-title-md">No discoverable registered members match yet</h3>
                  <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                    Only real AtheLix members who complete onboarding and opt into People directory discovery appear here.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Section B: Unclaimed Public Athlete Listings */}
          <section
            aria-label="Unclaimed public athlete listings"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-md)',
              paddingTop: 'var(--space-lg)',
              borderTop: '1px solid var(--outline)',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
              <h2 className="t-headline-editorial">Unclaimed public athlete listings</h2>
              <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                Not active AtheLix accounts · Cannot receive connection requests
              </span>
            </div>

            {filteredAthletes.length > 0 ? (
              <div className="feed-list">
                {filteredAthletes.map((athlete) => (
                  <article
                    key={athlete.id}
                    className="surface-card feed-card"
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 'var(--space-lg)',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: '58ch' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-sm)' }}>
                        <span className="t-title-md">{athlete.display_name}</span>
                        <span role="status" className="pill">
                          <UserX size={14} aria-hidden="true" />
                          <span>Unclaimed public listing</span>
                        </span>
                      </div>
                      <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                        {athlete.role_summary}
                        {athlete.affiliation ? ` · ${athlete.affiliation}` : ''}
                        {athlete.location ? ` · ${athlete.location}` : ''}
                      </span>
                      {athlete.summary && (
                        <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                          {athlete.summary}
                        </p>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-md)' }}>
                        <a
                          href={athlete.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-action-link t-label-sm"
                          style={{ padding: 0 }}
                        >
                          <Globe size={14} aria-hidden="true" />
                          <span>Official public source</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                        <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                          Verified {formatShortDate(athlete.last_verified_at)}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-sm)' }}>
                      <button
                        type="button"
                        onClick={() => handleCopyInvite(athlete)}
                        className="btn btn-secondary btn-sm"
                      >
                        {copiedAthleteId === athlete.id ? (
                          <>
                            <Check size={16} aria-hidden="true" />
                            <span>Invite link copied</span>
                          </>
                        ) : (
                          <>
                            <Mail size={16} aria-hidden="true" />
                            <span>Invite to AtheLix</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setClaimingAthlete(athlete)}
                        className="btn btn-secondary btn-sm"
                      >
                        Claim profile
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                No unclaimed public athlete listings match your current filter.
              </p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

export function ClaimBadge({ status }: { status: ClaimStatus }) {
  if (status === 'verified') {
    return (
      <span role="status" className="pill pill-primary-soft">
        <CheckCircle2 size={14} aria-hidden="true" />
        <span>Verified</span>
      </span>
    );
  }
  if (status === 'claimed') {
    return (
      <span role="status" className="pill pill-highlight">
        <UserCheck size={14} aria-hidden="true" />
        <span>Claimed</span>
      </span>
    );
  }
  return (
    <span role="status" className="pill">
      <HelpCircle size={14} aria-hidden="true" />
      <span>Unclaimed</span>
    </span>
  );
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(value));
}
