import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { NavPendingHint } from '@/components/NavPendingHint';

export function AuthShell({
  activeTab,
  children,
}: {
  activeTab: 'signin' | 'signup' | 'confirm' | 'recovery';
  children: ReactNode;
}) {
  return (
    <div className="standalone-shell">
      <header className="standalone-header">
        <BrandMark href="/" />
        <div className="standalone-header-right">
          <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
            Sports &amp; esports community
          </span>
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-editorial">
          <h1 className="t-display">A calmer home for teams, clubs, and players.</h1>
          <p className="t-body-lg" style={{ color: 'var(--on-surface-variant)', maxWidth: '58ch' }}>
            Follow verified organizations across traditional sports and esports, receive schedule updates, and control your own roster announcement consent.
          </p>
          <div className="auth-checklist">
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Verified email accounts protect member identity, organization pages, and player announcement consent.
            </p>
          </div>
        </section>

        <section className="auth-panel-wrap" aria-label="Authentication">
          <nav className="tab-row" aria-label="Authentication views">
            <Link
              href="/login"
              prefetch={true}
              aria-current={activeTab === 'signin' ? 'page' : undefined}
              className={`tab-pill ${activeTab === 'signin' ? 'is-active' : ''}`}
            >
              <span>Sign in</span>
              <NavPendingHint />
            </Link>
            <Link
              href="/signup"
              prefetch={true}
              aria-current={activeTab === 'signup' ? 'page' : undefined}
              className={`tab-pill ${activeTab === 'signup' ? 'is-active' : ''}`}
            >
              <span>Create account</span>
              <NavPendingHint />
            </Link>
            <Link
              href="/signup?confirmed=pending"
              prefetch={true}
              aria-current={activeTab === 'confirm' ? 'page' : undefined}
              className={`tab-pill ${activeTab === 'confirm' ? 'is-active' : ''}`}
            >
              <span>Email confirmation</span>
              <NavPendingHint />
            </Link>
            <Link
              href="/login?mode=recovery"
              prefetch={true}
              aria-current={activeTab === 'recovery' ? 'page' : undefined}
              className={`tab-pill ${activeTab === 'recovery' ? 'is-active' : ''}`}
            >
              <span>Password recovery</span>
              <NavPendingHint />
            </Link>
          </nav>

          <div key={activeTab} className="surface-card auth-card auth-card-animate">{children}</div>
        </section>
      </main>

      <footer className="standalone-footer">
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
