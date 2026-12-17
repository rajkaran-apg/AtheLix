import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';

export default function SetupPage() {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );

  return (
    <div className="standalone-shell">
      <header className="standalone-header narrow">
        <BrandMark href="/" />
      </header>

      <main className="onboarding-main">
        <section className="surface-card onboarding-card">
          <span className="pill pill-secondary" style={{ alignSelf: 'flex-start' }}>
            <ShieldCheck size={16} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Production setup</span>
          </span>
          <h1 className="t-display">
            {configured ? 'Backend connection needs attention.' : 'Connect AtheLix to its backend.'}
          </h1>
          <p className="t-body-lg" style={{ color: 'var(--on-surface-variant)' }}>
            Accounts, profiles, follows, posts, and event alerts need a real Supabase project. AtheLix will not show made-up members or activity while it is unconfigured.
          </p>
          <ol
            className="t-body-md"
            style={{
              paddingLeft: '20px',
              margin: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-sm)',
              color: 'var(--on-surface-variant)',
            }}
          >
            <li>Create a Supabase project for AtheLix.</li>
            <li>Copy its project URL and publishable key into a local <code>.env.local</code> file using <code>.env.example</code>.</li>
            <li>Apply the database migration in <code>supabase/migrations</code>, then restart the website.</li>
          </ol>
          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <Link className="btn btn-primary" href="/login">
              <span>Continue to sign in</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="standalone-footer narrow">
        <span className="t-label-sm">&copy; {new Date().getFullYear()} Team InfoCode</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
          <Link href="/terms" className="text-action-link t-label-sm">
            Terms
          </Link>
          <Link href="/privacy" className="text-action-link t-label-sm">
            Privacy
          </Link>
        </div>
      </footer>
    </div>
  );
}
