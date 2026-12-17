'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import logoImg from '../../public/athelix-logo.png';

const INTRO_SESSION_KEY = 'athelix_intro_seen';

export function OpeningIntro({ skipByDefault = false }: { skipByDefault?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (skipByDefault || typeof window === 'undefined') return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const alreadySeen = window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1';

    if (prefersReduced || alreadySeen) {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
      return;
    }

    const startTimer = window.setTimeout(() => setVisible(true), 0);
    const fadeTimer = window.setTimeout(() => setFading(true), 1050);
    const hideTimer = window.setTimeout(() => {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
      setVisible(false);
    }, 1350);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [skipByDefault]);

  function handleDismiss() {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    }
    setFading(true);
    window.setTimeout(() => setVisible(false), 200);
  }

  if (!visible) return null;

  return (
    <div
      className={`opening-screen ${fading ? 'is-fading' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label="Welcome to AtheLix"
      onKeyDown={(event) => {
        if (event.key === 'Escape') handleDismiss();
      }}
    >
      <div className="opening-screen-inner">
        <svg
          aria-hidden="true"
          viewBox="0 0 220 96"
          className="opening-court-svg"
          fill="none"
        >
          <rect
            x="8"
            y="8"
            width="204"
            height="80"
            rx="10"
            stroke="currentColor"
            strokeWidth="1.75"
            className="opening-stroke-outer"
          />
          <line
            x1="110"
            y1="8"
            x2="110"
            y2="88"
            stroke="currentColor"
            strokeWidth="1.5"
            className="opening-stroke-mid"
          />
          <circle
            cx="110"
            cy="48"
            r="20"
            stroke="currentColor"
            strokeWidth="1.5"
            className="opening-stroke-circle"
          />
        </svg>

        <div className="opening-brand-lockup">
          <span
            className="brand-mark-box"
            style={{ width: 40, height: 40, overflow: 'hidden' }}
            aria-hidden="true"
          >
            <Image
              src={logoImg}
              alt=""
              width={40}
              height={40}
              priority
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </span>
          <span className="t-headline-lg">AtheLix</span>
        </div>

        <p className="t-body-md text-muted" style={{ textAlign: 'center', maxWidth: '34ch' }}>
          Sports and esports organizations, schedules, and member connections.
        </p>

        <button
          type="button"
          onClick={handleDismiss}
          className="btn btn-secondary btn-sm"
        >
          Continue to sign in
        </button>
      </div>
    </div>
  );
}
