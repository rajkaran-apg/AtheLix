import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, CheckCircle2, KeyRound } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { getSupabaseConfig } from '@/lib/supabase/config';
import { AuthRedirectNotice } from '@/components/AuthRedirectNotice';
import { AuthShell } from '@/components/AuthShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { SubmitButton } from '@/components/SubmitButton';
import { updateRecoveredPassword } from '@/app/login/actions';

export const metadata: Metadata = {
  title: 'Reset password',
};

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; status?: string }>;
}) {
  if (!getSupabaseConfig()) redirect('/setup');
  const [params, supabase] = await Promise.all([searchParams, createClient()]);

  if (params.status === 'success') {
    const loginTarget = `/login?message=${encodeURIComponent('Password changed. You can now sign in with your new password.')}`;
    return (
      <AuthShell activeTab="recovery">
        <div className="icon-circle">
          <CheckCircle2 size={24} aria-hidden="true" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
          <h2 className="t-headline-md">Password changed</h2>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            Your password has been recovered and updated. Temporary recovery access has been closed so you can sign in with your new password.
          </p>
        </div>

        <AuthRedirectNotice href={loginTarget} seconds={5} buttonLabel="Sign in now" />
      </AuthShell>
    );
  }

  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  if (!user) {
    return (
      <AuthShell activeTab="recovery">
        <div className="auth-card-head">
          <div>
            <h2 className="t-headline-md">Reset link expired</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Open the password reset link in the same browser where you requested it, or request a fresh link.
            </p>
          </div>
        </div>

        <FeedbackBanner
          variant="error"
          title="No active recovery session"
          message={params.error || 'Your password reset session is missing or has expired.'}
        />

        <Link href="/login?mode=recovery" className="btn btn-primary btn-wide">
          <span>Request new reset link</span>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell activeTab="recovery">
      <div className="auth-card-head">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 className="t-headline-md">Choose a new password</h2>
          </div>
          <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            {user.email ? `Updating password for ${user.email}.` : 'Enter and confirm your new password below.'}
          </p>
        </div>
      </div>

      {params.error && (
        <FeedbackBanner variant="error" title="Could not update password" message={params.error} />
      )}

      <form action={updateRecoveredPassword} className="form-stack">
        <label className="field-group">
          <span className="field-label">New password</span>
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder="Minimum 8 characters"
            className="input-control"
          />
        </label>

        <label className="field-group">
          <span className="field-label">Confirm new password</span>
          <input
            type="password"
            name="confirmPassword"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder="Re-enter your new password"
            className="input-control"
          />
        </label>

        <SubmitButton pendingLabel="Updating password…" className="btn btn-primary btn-wide">
          <span>Update password</span>
          <ArrowRight size={16} aria-hidden="true" />
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
