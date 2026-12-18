import type { Metadata } from 'next';
import Link from 'next/link';
import { Ban, CheckCircle2, Info, LogOut, MinusCircle, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { ProfileSettingsEditor } from '@/components/ProfileSettingsEditor';
import {
  AppearanceSelector,
  DiscoverabilityPrivacyControl,
  EmailPreferenceControl,
  MfaEnrollmentCard,
} from '@/components/SettingsControls';
import { SubmitButton } from '@/components/SubmitButton';
import { getShellContext } from '@/lib/app-shell';
import { createClient, getFastSessionUserId } from '@/lib/supabase/server';
import { signOut } from '../home/actions';
import { grantRosterConsent, revokeRosterConsent } from './actions';

export const metadata: Metadata = {
  title: 'Settings',
};

export const dynamic = 'force-dynamic';

const CONSENT_ORG_LIMIT = 25;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; consent?: string; orgQ?: string }>;
}) {
  const [preClient, fastUid, params] = await Promise.all([
    createClient(),
    getFastSessionUserId(),
    searchParams,
  ]);

  const rawOrgQ = (params.orgQ || '').trim();
  const safeOrgQ = rawOrgQ.replace(/[%_\\,()]/g, ' ').trim();

  let orgsQuery = preClient && fastUid
    ? preClient
        .from('organizations')
        .select('id,name,sport_or_game')
        .eq('is_listed', true)
        .eq('is_suspended', false)
        .order('name')
        .limit(CONSENT_ORG_LIMIT)
    : null;

  if (orgsQuery && safeOrgQ) {
    orgsQuery = orgsQuery.ilike('name', `%${safeOrgQ}%`);
  }

  const [{ shell }, { data: baseOrgs }, { data: consents }] = await Promise.all([
    getShellContext({ requireOnboarded: true }),
    orgsQuery ?? Promise.resolve({ data: [] }),
    preClient && fastUid
      ? preClient
          .from('announcement_consents')
          .select('organization_id,revoked_at')
          .eq('player_id', fastUid)
      : Promise.resolve({ data: [] }),
  ]);

  const activeConsents = new Set(
    (consents || []).filter((consent) => !consent.revoked_at).map((consent) => consent.organization_id),
  );

  let organizations = (baseOrgs || []) as { id: string; name: string; sport_or_game: string }[];
  if (!safeOrgQ && preClient && activeConsents.size > 0) {
    const loadedIds = new Set(organizations.map((org) => org.id));
    const missingConsentIds = [...activeConsents].filter((id) => !loadedIds.has(id));
    if (missingConsentIds.length > 0) {
      const { data: extraOrgs } = await preClient
        .from('organizations')
        .select('id,name,sport_or_game')
        .in('id', missingConsentIds.slice(0, CONSENT_ORG_LIMIT))
        .eq('is_listed', true)
        .eq('is_suspended', false);
      if (extraOrgs?.length) {
        organizations = [...extraOrgs, ...organizations];
      }
    }
  }

  return (
    <AppShell shell={shell} active="settings" mobileTitle="Settings">
      <header className="page-head" style={{ maxWidth: 768 }}>
        <h1 className="t-display">Settings &amp; consent</h1>
        <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
          Manage your profile, appearance, networking privacy, player-announcement consent, and MFA security.
        </p>
        <nav aria-label="Settings sections" className="tab-row" style={{ marginTop: 'var(--space-sm)' }}>
          <a href="#profile" className="tab-pill">Profile</a>
          <a href="#appearance" className="tab-pill">Appearance</a>
          <a href="#privacy" className="tab-pill">Privacy</a>
          <a href="#security" className="tab-pill">Security</a>
          <a href="#consent" className="tab-pill">Consent</a>
          <a href="#notifications" className="tab-pill">Email alerts</a>
        </nav>
      </header>

      <div style={{ maxWidth: 768, display: 'flex', flexDirection: 'column', gap: 'var(--space-xl)' }}>
        {params.error && <FeedbackBanner variant="error" title="Could not update settings" message={params.error} />}
        {params.consent && (
          <FeedbackBanner
            variant="success"
            message={`Roster announcement consent ${params.consent === 'granted' ? 'granted' : 'revoked'}.`}
          />
        )}

        {/* Section 1: Account Summary */}
        <section className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <h2 className="t-headline-editorial">Account summary</h2>
              <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                {shell.profile.display_name || 'Member'} · {shell.user.email}
              </span>
              <span className="t-label-sm" style={{ color: 'var(--primary)' }}>
                Email verified · {[shell.profile.role, shell.profile.discipline].filter(Boolean).join(' · ')}
              </span>
            </div>

            <form action={signOut}>
              <SubmitButton pendingLabel="Signing out…" className="btn btn-danger btn-sm">
                <LogOut size={16} aria-hidden="true" />
                <span>Sign out</span>
              </SubmitButton>
            </form>
          </div>
        </section>

        {/* Section 2: Profile & Avatar */}
        <section id="profile" aria-labelledby="profile-heading" className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 id="profile-heading" className="t-headline-editorial">
              Profile
            </h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              View and update your personal details and profile picture. Your email stays private inside your account.
            </p>
          </div>

          <ProfileSettingsEditor
            userId={shell.user.id}
            initialProfile={{
              display_name: shell.profile.display_name,
              discipline: shell.profile.discipline,
              role: shell.profile.role,
              location: shell.profile.location,
              bio: shell.profile.bio,
              avatar_path: shell.profile.avatar_path,
            }}
          />
        </section>

        {/* Section 3: Appearance (Light / Dark / System) */}
        <section id="appearance" aria-labelledby="appearance-heading" className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 id="appearance-heading" className="t-headline-editorial">
              Appearance
            </h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Choose Light, Dark, or follow your device System appearance. Your selection is saved across sessions.
            </p>
          </div>

          <AppearanceSelector />
        </section>

        {/* Section 3: Discoverability & Networking Privacy */}
        <section id="privacy" className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 className="t-headline-editorial">Discoverability &amp; networking privacy</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Control whether you appear in the People directory and who can send you connection requests.
            </p>
          </div>

          <DiscoverabilityPrivacyControl
            initialDiscoverable={shell.profile.is_discoverable}
            initialAllowNetworking={shell.profile.allow_networking_requests}
          />
        </section>

        {/* Section 5: Two-Factor Authentication (MFA) */}
        <section id="security" className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 className="t-headline-editorial">Security &amp; MFA</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Configure two-factor authentication for your AtheLix account.
            </p>
          </div>

          <MfaEnrollmentCard isAdmin={shell.isAdmin} />
        </section>

        {/* Section 6: Per-Organization Player-Announcement Consent */}
        <section id="consent" className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 className="t-headline-editorial">Player-announcement consent</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Control which organizations may announce you as a new player. Revoking consent immediately prevents that announcement from continuing to appear in feeds or on the organization profile.
            </p>
          </div>

          <form
            method="GET"
            action="/settings#consent"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-sm)', alignItems: 'center' }}
          >
            <input
              type="search"
              name="orgQ"
              defaultValue={rawOrgQ}
              aria-label="Search listed organizations for consent"
              placeholder="Search organizations by name…"
              className="input-control"
              style={{ flex: '1 1 240px' }}
            />
            <button type="submit" className="btn btn-secondary btn-sm">
              Search
            </button>
            {rawOrgQ && (
              <Link href="/settings#consent" className="btn btn-ghost btn-sm">
                Clear
              </Link>
            )}
          </form>

          {organizations.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
              {organizations.map((org) => {
                const isGranted = activeConsents.has(org.id);
                return (
                  <article key={org.id} className="inset-box consent-row">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <span className="t-title-md">{org.name}</span>
                      <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                        {org.sport_or_game}
                      </span>
                      {isGranted ? (
                        <span className="pill pill-secondary" style={{ alignSelf: 'flex-start' }}>
                          <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                          <span>Consent active</span>
                        </span>
                      ) : (
                        <span className="pill pill-surface" style={{ alignSelf: 'flex-start' }}>
                          <MinusCircle size={14} aria-hidden="true" />
                          <span>Consent not granted</span>
                        </span>
                      )}
                    </div>

                    {isGranted ? (
                      <form action={revokeRosterConsent}>
                        <input type="hidden" name="organizationId" value={org.id} />
                        <SubmitButton pendingLabel="Revoking…" className="btn btn-danger btn-sm">
                          <Ban size={16} aria-hidden="true" />
                          <span>Revoke consent</span>
                        </SubmitButton>
                      </form>
                    ) : (
                      <form action={grantRosterConsent}>
                        <input type="hidden" name="organizationId" value={org.id} />
                        <SubmitButton pendingLabel="Saving…" className="btn btn-primary btn-sm">
                          <ShieldCheck size={16} aria-hidden="true" />
                          <span>Allow announcements</span>
                        </SubmitButton>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              {rawOrgQ
                ? `No listed organizations matched "${rawOrgQ}".`
                : 'There are no listed organizations to manage consent for yet.'}
            </p>
          )}
          {organizations.length >= CONSENT_ORG_LIMIT && (
            <p className="t-body-xs" style={{ color: 'var(--on-surface-variant)', margin: 0 }}>
              Showing up to {CONSENT_ORG_LIMIT} organizations alongside active consents. Search by name to locate any listed organization.
            </p>
          )}
        </section>

        {/* Section 7: Email Notification Preferences */}
        <section id="notifications" className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 'var(--space-md)', borderBottom: '1px solid var(--outline)' }}>
            <h2 className="t-headline-editorial">Email notification preference</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Save your preference for email summaries of event changes and organization decisions.
            </p>
          </div>

          <EmailPreferenceControl initialEnabled={shell.profile.email_event_alerts} />

          <div className="callout-box" style={{ padding: 'var(--space-md)', display: 'flex', alignItems: 'flex-start', gap: 'var(--space-sm)' }}>
            <Info size={20} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <p className="t-body-md">
              Delivery status: Your preference is saved, while email delivery is currently limited to account verification and password recovery. All community updates remain available in-app under Notifications.
            </p>
          </div>
        </section>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-lg)', paddingTop: 'var(--space-sm)' }}>
          <Link href="/terms" className="text-action-link t-label-sm">
            Terms of Service
          </Link>
          <Link href="/privacy" className="text-action-link t-label-sm">
            Privacy Policy
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
