import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

const AUTH_FLOW_COOKIE = 'athelix_auth_flow';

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

function hasRecoveryAmr(
  methods: Array<string | { method?: string }> | undefined | null,
): boolean {
  if (!methods) return false;
  return methods.some((entry) =>
    typeof entry === 'string' ? entry === 'recovery' : entry?.method === 'recovery',
  );
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  const rawType = params.get('type');
  const flow = params.get('flow');
  const safeNext = getSafeNextPath(params.get('next'));
  const incomingError = params.get('error_description') || params.get('error');
  const cookieFlow = request.cookies.get(AUTH_FLOW_COOKIE)?.value;

  let isRecovery =
    flow === 'recovery' ||
    rawType === 'recovery' ||
    cookieFlow === 'recovery' ||
    safeNext?.startsWith('/auth/reset-password') === true;

  if (incomingError) {
    const dest = isRecovery
      ? `/login?mode=recovery&error=${encodeURIComponent(incomingError)}`
      : `/signup?confirmed=pending&error=${encodeURIComponent(incomingError)}`;
    const res = NextResponse.redirect(new URL(dest, request.url));
    res.cookies.delete(AUTH_FLOW_COOKIE);
    return res;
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
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      verified = true;
      const redirectType = (data as { redirectType?: string | null } | null)?.redirectType;
      if (redirectType === 'recovery') {
        isRecovery = true;
      }
    } else {
      authErrorMessage = error.message;
    }
  }

  if (verified) {
    if (!isRecovery) {
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (hasRecoveryAmr(aalData?.currentAuthenticationMethods)) {
        isRecovery = true;
      }
    }

    revalidatePath('/', 'layout');

    if (isRecovery) {
      const res = NextResponse.redirect(new URL('/auth/reset-password', request.url));
      res.cookies.delete(AUTH_FLOW_COOKIE);
      return res;
    }

    await supabase.auth.signOut();
    revalidatePath('/', 'layout');
    const res = NextResponse.redirect(new URL('/signup?confirmed=verified', request.url));
    res.cookies.delete(AUTH_FLOW_COOKIE);
    return res;
  }

  if (isRecovery) {
    const message = isPkceVerifierError(authErrorMessage)
      ? 'Open the password reset link in the same browser where you requested it, or request a fresh reset link below.'
      : 'Password reset link is invalid or has expired. Request a new link below.';
    const res = NextResponse.redirect(
      new URL(`/login?mode=recovery&error=${encodeURIComponent(message)}`, request.url),
    );
    res.cookies.delete(AUTH_FLOW_COOKIE);
    return res;
  }

  if (code && isPkceVerifierError(authErrorMessage)) {
    const res = NextResponse.redirect(
      new URL('/signup?confirmed=verified&cross_browser=1', request.url),
    );
    res.cookies.delete(AUTH_FLOW_COOKIE);
    return res;
  }

  const res = NextResponse.redirect(
    new URL(
      `/signup?confirmed=pending&error=${encodeURIComponent('Confirmation link expired or invalid. Request a fresh link below.')}`,
      request.url,
    ),
  );
  res.cookies.delete(AUTH_FLOW_COOKIE);
  return res;
}
