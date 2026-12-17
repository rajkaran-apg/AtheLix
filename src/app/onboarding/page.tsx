import { redirect } from 'next/navigation';
import { ArrowRight, Shield } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { BrandMark } from '@/components/BrandMark';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { SubmitButton } from '@/components/SubmitButton';
import { PROFILE_DISCIPLINES, PROFILE_ROLES } from '@/lib/profile';
import { signOut } from '../home/actions';
import { saveProfile } from './actions';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_completed,display_name,discipline,role,location,bio')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.onboarding_completed) redirect('/home');
  const params = await searchParams;

  return (
    <div className="standalone-shell">
      <header className="standalone-header narrow">
        <BrandMark />
        <div className="standalone-header-right">
          <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
            Step 2 of 2 · Profile setup
          </span>
        </div>
      </header>

      <main className="onboarding-main">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
            <span className="t-label-sm" style={{ color: 'var(--primary)' }}>
              Account verified
            </span>
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
              Required before entering community
            </span>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={2}
            aria-valuemin={1}
            aria-valuemax={2}
            aria-label="Onboarding progress: Step 2 of 2"
          >
            <div className="progress-fill" />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
          <h1 className="t-display">Complete your member profile</h1>
          <p className="t-body-lg" style={{ color: 'var(--on-surface-variant)' }}>
            Tell organizations and teammates who you are. You can update these details or manage announcement consent anytime in Settings.
          </p>
        </div>

        {params.error && <FeedbackBanner variant="error" title="Profile could not be saved" message={params.error} />}

        <form action={saveProfile} className="surface-card onboarding-card">
          <section className="form-stack">
            <div className="section-divider-head">
              <h2 className="t-headline-md">Required details</h2>
              <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                All 3 fields required
              </span>
            </div>

            <label className="field-group">
              <span className="field-label">
                Display name <span className="field-required">*</span>
              </span>
              <input
                name="displayName"
                type="text"
                defaultValue={profile?.display_name || ''}
                minLength={2}
                maxLength={60}
                required
                placeholder="How you want to appear on AtheLix"
                aria-describedby="display-name-hint"
                className="input-control"
              />
              <span id="display-name-hint" className="field-hint">
                Visible to signed-in members and organizations you interact with.
              </span>
            </label>

            <div className="form-grid-2">
              <label className="field-group">
                <span className="field-label">
                  Primary sport or game <span className="field-required">*</span>
                </span>
                <input
                  name="discipline"
                  type="text"
                  list="discipline-options"
                  defaultValue={profile?.discipline || ''}
                  required
                  maxLength={80}
                  placeholder="e.g. Track & Field, Football, VALORANT"
                  className="input-control"
                />
                <datalist id="discipline-options">
                  {PROFILE_DISCIPLINES.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </label>

              <label className="field-group">
                <span className="field-label">
                  Community role <span className="field-required">*</span>
                </span>
                <select name="role" required defaultValue={profile?.role || ''} className="select-control">
                  <option value="" disabled>
                    Select your role
                  </option>
                  {PROFILE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="form-stack">
            <div className="section-divider-head">
              <h2 className="t-headline-md">Optional context</h2>
              <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                Optional
              </span>
            </div>

            <label className="field-group">
              <span className="field-label">
                Location <span className="field-optional">(optional)</span>
              </span>
              <input
                name="location"
                type="text"
                defaultValue={profile?.location || ''}
                maxLength={100}
                placeholder="City, region, or online server region"
                className="input-control"
              />
            </label>

            <label className="field-group">
              <span className="field-label">
                Short bio <span className="field-optional">(optional)</span>
              </span>
              <textarea
                name="bio"
                rows={3}
                defaultValue={profile?.bio || ''}
                maxLength={300}
                placeholder="The teams you play for, what you are working on, or what you follow."
                className="textarea-control"
              />
            </label>
          </section>

          <aside className="callout-box" style={{ padding: 'var(--space-lg)', display: 'flex', alignItems: 'flex-start', gap: 'var(--space-md)' }}>
            <Shield size={22} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
              <span className="t-label-lg">Privacy &amp; roster consent</span>
              <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                Organizations cannot announce you as a new player on AtheLix unless you explicitly grant consent per organization in Settings. You can revoke that consent at any time.
              </p>
            </div>
          </aside>

          <div className="submit-row">
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
              Next: Discover teams &amp; organizations to follow
            </span>
            <SubmitButton pendingLabel="Saving profile…" className="btn btn-primary">
              <span>Save profile and continue</span>
              <ArrowRight size={18} aria-hidden="true" />
            </SubmitButton>
          </div>
        </form>
      </main>

      <footer className="standalone-footer narrow">
        <span className="t-label-sm">AtheLix</span>
        <form action={signOut}>
          <button type="submit" className="text-action-link t-label-sm" style={{ background: 'none', border: 0, padding: 0 }}>
            Sign out
          </button>
        </form>
      </footer>
    </div>
  );
}
