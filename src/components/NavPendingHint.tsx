'use client';

import { useLinkStatus } from 'next/link';

/**
 * Zero-layout-shift pending indicator powered by Next.js `useLinkStatus`.
 * Renders an inline pulse dot and top progress bar only when an unprefetched
 * navigation is actively waiting on the network.
 */
export function NavPendingHint() {
  const { pending } = useLinkStatus();
  return (
    <>
      <span
        aria-hidden="true"
        className={`nav-pending-dot ${pending ? 'is-pending' : ''}`}
      />
      {pending && <span aria-hidden="true" className="nav-pending-topbar" />}
    </>
  );
}
