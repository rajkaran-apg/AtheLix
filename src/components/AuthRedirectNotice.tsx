'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';

/** Displays a live countdown and navigates to the destination route automatically. */
export function AuthRedirectNotice({
  href,
  seconds = 5,
  buttonLabel = 'Sign in now',
}: {
  href: string;
  seconds?: number;
  buttonLabel?: string;
}) {
  const router = useRouter();
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    if (remaining <= 0) {
      router.replace(href);
      return;
    }
    const timer = window.setTimeout(() => {
      setRemaining((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [remaining, href, router]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
      <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }} aria-live="polite">
        Redirecting to sign in in {Math.max(remaining, 0)}s…
      </p>
      <Link href={href} className="btn btn-primary btn-wide">
        <span>{buttonLabel}</span>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
