import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';

export const metadata: Metadata = {
  title: 'Terms of Service',
};

export default function TermsPage() {
  return (
    <div className="standalone-shell">
      <header className="standalone-header narrow">
        <BrandMark href="/" />
        <Link href="/login" className="text-action-link">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to sign in</span>
        </Link>
      </header>

      <main className="onboarding-main">
        <article className="surface-card onboarding-card">
          <div className="stack-sm">
            <span className="eyebrow">Platform Guidelines</span>
            <h1 className="t-display">Terms of Service</h1>
            <p className="t-label-sm text-muted">AtheLix Community Network</p>
          </div>

          <section className="stack-sm">
            <h2 className="t-title-md">1. Accounts and eligibility</h2>
            <p className="t-body-md text-muted">
              AtheLix requires a verified email address to sign in and participate in community feeds, organization directories, and member networking. You are responsible for safeguarding your login credentials and authenticator factor.
            </p>
          </section>

          <section className="stack-sm">
            <h2 className="t-title-md">2. Public listings and organization claims</h2>
            <p className="t-body-md text-muted">
              Starter directory entries marked unclaimed represent public reference records sourced from official websites or federations. Submitting a claim or new listing request requires moderator verification before owner privileges are granted.
            </p>
          </section>

          <section className="stack-sm">
            <h2 className="t-title-md">3. Roster announcements and player consent</h2>
            <p className="t-body-md text-muted">
              Organizations may only publish roster announcements mentioning a registered member while active consent is granted by that member. Revoking consent in Settings stops any announcement from appearing publicly.
            </p>
          </section>

          <section className="stack-sm">
            <h2 className="t-title-md">4. Moderation, suspensions, and safety controls</h2>
            <p className="t-body-md text-muted">
              Platform moderators and the Main Administrator review reported content, listing claims, and policy violations. Enforcement actions, suspensions, and service switches are recorded in the administrator audit log with a documented reason.
            </p>
          </section>
        </article>
      </main>

      <footer className="standalone-footer narrow">
        <Link href="/privacy" className="text-action-link t-label-sm">
          Privacy Policy
        </Link>
        <Link href="/login" className="text-action-link t-label-sm">
          Sign in
        </Link>
      </footer>
    </div>
  );
}
