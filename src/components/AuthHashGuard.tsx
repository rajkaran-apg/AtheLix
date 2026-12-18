'use client';

import { useEffect } from 'react';
import { createClient as createBrowserSupabase } from '@/lib/supabase/browser';

/**
 * Catches implicit/fallback auth fragments (`#access_token=...&type=recovery` or `#error=...`)
 * if an auth email redirects to `/` or another route instead of `/auth/callback`.
 */
export function AuthHashGuard() {
  useEffect(() => {
    const rawHash = window.location.hash;
    if (!rawHash || rawHash.length < 2) return;

    const hashParams = new URLSearchParams(rawHash.slice(1));
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    const type = hashParams.get('type');
    const errorDescription = hashParams.get('error_description') || hashParams.get('error');

    if (!accessToken && !errorDescription) return;

    const supabase = createBrowserSupabase();
    if (!supabase) return;

    let cancelled = false;

    void (async () => {
      if (errorDescription) {
        const target =
          type === 'recovery'
            ? `/login?mode=recovery&error=${encodeURIComponent(errorDescription)}`
            : `/signup?confirmed=pending&error=${encodeURIComponent(errorDescription)}`;
        if (!cancelled) window.location.replace(target);
        return;
      }

      if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (cancelled) return;

        if (!error && type === 'recovery') {
          window.location.replace('/auth/reset-password');
          return;
        }

        if (!error && (type === 'signup' || type === 'email')) {
          await supabase.auth.signOut();
          if (!cancelled) window.location.replace('/signup?confirmed=verified');
          return;
        }

        if (error) {
          window.location.replace(
            `/login?mode=recovery&error=${encodeURIComponent(error.message)}`,
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
