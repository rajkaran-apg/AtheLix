import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, CheckCircle2, MailCheck } from 'lucide-react';
import { getFastSessionUserId } from '@/lib/supabase/server';
import { getSupabaseConfig } from '@/lib/supabase/config';
import { getCachedPlatformControls } from '@/lib/platform-controls';
import { AuthRedirectNotice } from '@/components/AuthRedirectNotice';
import { AuthShell } from '@/components/AuthShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { SubmitButton } from '@/components/SubmitButton';
import { resendConfirmation, signup } from '../login/actions';

export const metadata: Metadata = {
  title: 'Create account',
};

export const dynamic = 'force-dynamic';

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; confirmed?: string; email?: string; cross_browser?: string }>;
}) {
  if (!getSupabaseConfig()) redirect('/setup');
  const [userId, controls, params] = await Promise.all([
    getFastSessionUserId(),
    getCachedPlatformControls(),
    searchParams,
  ]);

  if (params.confirmed === 'verified') {
    const loginHref = `/login?message=${encodeURIComponent('Email confirmed. Sign in with your email and password.')}`;
    return (
      <AuthShell activeTab="confirm">
        <div className="icon-circle">
          <CheckCircle2 size={24} aria-hidden="true" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
          <h2 className="t-headline-md">Email and account confirmed</h2>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            {params.cross_browser === '1'
              ? 'Your email verification completed. Because the link was opened in a different browser or app, please sign in now to continue.'
              : 'Your email address and credentials are confirmed. You can sign in now to complete your AtheLix profile.'}
          </p>
        </div>

        <AuthRedirectNotice href={loginHref} seconds={5} buttonLabel="Sign in now" />
      </AuthShell>
    );
  }

  if (userId) redirect('/onboarding');

  const isConfirmView = params.confirmed === 'pending';
  const signupsBlocked = controls.maintenance_mode || controls.signups_paused;

  if (isConfirmView) {
    return (
      <AuthShell activeTab="confirm">
        <div className="icon-circle">
          <MailCheck size={24} aria-hidden="true" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
          <h2 className="t-headline-md">Check your inbox to confirm your email</h2>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            {params.email
              ? `We sent a confirmation link to ${params.email}. Open the link to verify your address and continue to profile setup.`
              : 'Open the confirmation link sent to your email address to verify your account and continue to profile setup.'}
          </p>
        </div>

        {params.error && <FeedbackBanner variant="error" title="Could not resend email" message={params.error} />}
        {params.message && <FeedbackBanner variant="success" message={params.message} />}

        <div className="inset-box" style={{ padding: 'var(--space-lg)', display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          <span className="t-label-lg">Did not receive the email?</span>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            Check your spam folder or request a fresh confirmation link.
          </p>
          <form action={resendConfirmation} className="form-stack" style={{ gap: 'var(--space-md)' }}>
            <label className="field-group">
              <span className="field-label">Account email address</span>
              <input
                type="email"
                name="email"
                required
                defaultValue={params.email || ''}
                placeholder="name@example.com"
                className="input-control"
              />
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-md)' }}>
              <SubmitButton pendingLabel="Sending…" className="btn btn-secondary btn-sm">
                Resend confirmation email
              </SubmitButton>
              <Link href="/login" className="text-action-link">
                Back to sign in
              </Link>
            </div>
          </form>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell activeTab="signup">
      <div className="auth-card-head">
        <div>
          <h2 className="t-headline-md">Create your account</h2>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            You will confirm your email before completing your profile.
          </p>
        </div>
        <Link href="/login" className="text-action-link">
          Sign in instead
        </Link>
      </div>

      {signupsBlocked && (
        <FeedbackBanner
          variant="error"
          title="Registrations temporarily paused"
          message={
            controls.maintenance_message ||
            'Platform administrators have temporarily paused new account sign-ups. Existing members can still sign in.'
          }
        />
      )}
      {params.error && <FeedbackBanner variant="error" title="Could not create account" message={params.error} />}
      {params.message && <FeedbackBanner variant="success" message={params.message} />}

      <form action={signup} className="form-stack">
        <label className="field-group">
          <span className="field-label">Email address</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            disabled={signupsBlocked}
            placeholder="name@example.com"
            aria-describedby="signup-email-hint"
            className="input-control"
          />
          <span id="signup-email-hint" className="field-hint">
            We send a single confirmation link to verify your account.
          </span>
        </label>

        <label className="field-group">
          <span className="field-label">Create password</span>
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            required
            minLength={8}
            disabled={signupsBlocked}
            placeholder="Minimum 8 characters"
            className="input-control"
          />
        </label>

        <SubmitButton pendingLabel="Creating account…" disabled={signupsBlocked} className="btn btn-primary btn-wide">
          <span>Create account</span>
          <ArrowRight size={16} aria-hidden="true" />
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
