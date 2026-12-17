import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';

export const metadata: Metadata = {
  title: 'Privacy Policy',
};

export default function PrivacyPage() {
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
            <span className="eyebrow">Data &amp; Consent</span>
            <h1 className="t-display">Privacy Policy</h1>
            <p className="t-label-sm text-muted">AtheLix Community Network</p>
          </div>

          <section className="stack-sm">
            <h2 className="t-title-md">1. Information you provide</h2>
            <p className="t-body-md text-muted">
              AtheLix stores your authentication email securely inside Supabase Auth and stores the profile fields you enter during onboarding (display name, primary sport or game, role, location, and bio). Email addresses are never exposed on public directories, People cards, or admin governance lists.
            </p>
          </section>

          <section className="stack-sm">
            <h2 className="t-title-md">2. Discoverability and networking controls</h2>
            <p className="t-body-md text-muted">
              You control whether your profile appears in the People directory and whether other members can send you connection requests inside Settings. Blocking a member immediately removes any pending or accepted connection and hides interactions between both accounts.
            </p>
          </section>

          <section className="stack-sm">
            <h2 className="t-title-md">3. Member post audiences and roster consent</h2>
            <p className="t-body-md text-muted">
              Member updates respect explicit audience rules enforced by database row-level security (private, accepted connections only, or all signed-in members). Player announcement consent is opt-in per organization and can be revoked anytime in Settings.
            </p>
          </section>

          <section className="stack-sm">
            <h2 className="t-title-md">4. Local browser storage</h2>
            <p className="t-body-md text-muted">
              Authentication session cookies keep you signed in securely, and local browser storage remembers your Settings appearance preference (Light, Dark, or System) across routes.
            </p>
          </section>
        </article>
      </main>

      <footer className="standalone-footer narrow">
        <Link href="/terms" className="text-action-link t-label-sm">
          Terms of Service
        </Link>
        <Link href="/login" className="text-action-link t-label-sm">
          Sign in
        </Link>
      </footer>
    </div>
  );
}
