import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { getFastSessionUserId } from '@/lib/supabase/server';
import { getSupabaseConfig } from '@/lib/supabase/config';
import { AuthShell } from '@/components/AuthShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { OpeningIntro } from '@/components/OpeningIntro';
import { SubmitButton } from '@/components/SubmitButton';
import { login, requestPasswordReset } from './actions';

export const metadata: Metadata = {
  title: 'Sign in',
};

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; mode?: string }>;
}) {
  if (!getSupabaseConfig()) redirect('/setup');
  const [userId, params] = await Promise.all([getFastSessionUserId(), searchParams]);
  if (userId) redirect('/');

  const isRecovery = params.mode === 'recovery';

  if (isRecovery) {
    return (
      <AuthShell activeTab="recovery">
        <div className="auth-card-head">
          <div>
            <h2 className="t-headline-md">Reset your password</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              We will email you a link to choose a new password.
            </p>
          </div>
          <Link href="/login" className="text-action-link">
            Back to sign in
          </Link>
        </div>

        {params.error && <FeedbackBanner variant="error" title="Could not send reset link" message={params.error} />}
        {params.message && <FeedbackBanner variant="success" message={params.message} />}

        <form action={requestPasswordReset} className="form-stack">
          <label className="field-group">
            <span className="field-label">Account email address</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              placeholder="name@example.com"
              className="input-control"
            />
          </label>
          <SubmitButton pendingLabel="Sending reset link…" className="btn btn-primary btn-wide">
            <span>Send reset link</span>
            <ArrowRight size={16} aria-hidden="true" />
          </SubmitButton>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell activeTab="signin">
      <OpeningIntro skipByDefault={Boolean(params.error || params.message)} />
      <div className="auth-card-head">
        <div>
          <h2 className="t-headline-md">Sign in to AtheLix</h2>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            Enter your verified email and password.
          </p>
        </div>
      </div>

      {params.error && <FeedbackBanner variant="error" title="Check your email or password" message={params.error} />}
      {params.message && <FeedbackBanner variant="success" message={params.message} />}

      <form action={login} className="form-stack">
        <label className="field-group">
          <span className="field-label">Email address</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            placeholder="name@example.com"
            className="input-control"
          />
        </label>

        <div className="field-group">
          <div className="field-label-row">
            <label htmlFor="login-password" className="field-label">
              Password
            </label>
            <Link href="/login?mode=recovery" className="text-action-link t-label-sm">
              Forgot password?
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            name="password"
            autoComplete="current-password"
            required
            minLength={8}
            placeholder="Enter your password"
            className="input-control"
          />
        </div>

        <SubmitButton pendingLabel="Signing in…" className="btn btn-primary btn-wide">
          <span>Sign in</span>
          <ArrowRight size={16} aria-hidden="true" />
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
