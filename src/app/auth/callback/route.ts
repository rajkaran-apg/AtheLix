import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

const SUPPORTED_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'recovery',
  'email_change',
  'email',
]);

function getSafeNextPath(rawNext: string | null): string | null {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return null;
  }
  return rawNext;
}

function isPkceVerifierError(message: string | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return lower.includes('code verifier') || lower.includes('flow state');
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  const rawType = params.get('type');
  const flow = params.get('flow');
  const safeNext = getSafeNextPath(params.get('next'));
  const incomingError = params.get('error_description') || params.get('error');

  const isRecovery =
    flow === 'recovery' ||
    rawType === 'recovery' ||
    safeNext?.startsWith('/auth/reset-password') === true;

  if (incomingError) {
    const dest = isRecovery
      ? `/login?mode=recovery&error=${encodeURIComponent(incomingError)}`
      : `/signup?confirmed=pending&error=${encodeURIComponent(incomingError)}`;
    return NextResponse.redirect(new URL(dest, request.url));
  }

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.redirect(new URL('/setup', request.url));
  }

  let verified = false;
  let authErrorMessage: string | undefined;

  if (tokenHash && rawType && SUPPORTED_OTP_TYPES.has(rawType as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType as EmailOtpType,
    });
    if (!error) verified = true;
    else authErrorMessage = error.message;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) verified = true;
    else authErrorMessage = error.message;
  }

  if (verified) {
    if (isRecovery) {
      return NextResponse.redirect(new URL(safeNext || '/auth/reset-password', request.url));
    }

    // Complete email verification cleanly and ask the member to sign in rather than skipping confirmation UX.
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL('/signup?confirmed=verified', request.url));
  }

  if (isRecovery) {
    const message = isPkceVerifierError(authErrorMessage)
      ? 'Open the password reset link in the same browser where you requested it, or request a fresh reset link below.'
      : 'Password reset link is invalid or has expired. Request a new link below.';
    return NextResponse.redirect(
      new URL(`/login?mode=recovery&error=${encodeURIComponent(message)}`, request.url),
    );
  }

  // If signup confirmation was opened from another device/browser, Supabase already verified
  // the user on /verify before redirecting here without a PKCE code_verifier cookie.
  if (code && isPkceVerifierError(authErrorMessage)) {
    return NextResponse.redirect(
      new URL('/signup?confirmed=verified&cross_browser=1', request.url),
    );
  }

  return NextResponse.redirect(
    new URL(
      `/signup?confirmed=pending&error=${encodeURIComponent('Confirmation link expired or invalid. Request a fresh link below.')}`,
      request.url,
    ),
  );
}
