'use server';

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getPlatformControls } from '@/lib/platform-controls';

const AUTH_FLOW_COOKIE = 'athelix_auth_flow';

async function getSiteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  }
  const h = await headers();
  const host = h.get('x-forwarded-host') || h.get('host');
  if (host) {
    const proto = h.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

export async function login(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  if (!email || password.length < 8) {
    redirect(`/login?error=${encodeURIComponent('Enter a valid email address and a password of at least 8 characters.')}`);
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    redirect(`/login?error=${encodeURIComponent('We could not sign you in. Check your details and try again.')}`);
  }
  revalidatePath('/', 'layout');
  redirect('/');
}

export async function signup(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const controls = await getPlatformControls(supabase);
  if (controls.maintenance_mode || controls.signups_paused) {
    redirect(
      `/signup?error=${encodeURIComponent(
        'New account registrations are temporarily paused by platform administrators.',
      )}`,
    );
  }
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  if (!email || password.length < 8) {
    redirect(`/signup?error=${encodeURIComponent('Enter a valid email address and a password of at least 8 characters.')}`);
  }
  const siteUrl = await getSiteUrl();
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_FLOW_COOKIE);

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${siteUrl}/auth/callback` },
  });
  if (error) redirect(`/signup?error=${encodeURIComponent(error.message)}`);
  redirect(`/signup?confirmed=pending&email=${encodeURIComponent(email)}&message=${encodeURIComponent('Check your email to confirm your account.')}`);
}

export async function resendConfirmation(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const email = String(formData.get('email') || '').trim().toLowerCase();
  if (!email) {
    redirect(`/signup?error=${encodeURIComponent('Enter your email address to request a new confirmation link.')}`);
  }
  const siteUrl = await getSiteUrl();
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_FLOW_COOKIE);

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: `${siteUrl}/auth/callback` },
  });
  if (error) {
    redirect(`/signup?confirmed=pending&email=${encodeURIComponent(email)}&error=${encodeURIComponent(error.message)}`);
  }
  redirect(`/signup?confirmed=pending&email=${encodeURIComponent(email)}&message=${encodeURIComponent('A fresh confirmation link has been sent to your inbox.')}`);
}

export async function requestPasswordReset(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const email = String(formData.get('email') || '').trim().toLowerCase();
  if (!email) {
    redirect(`/login?mode=recovery&error=${encodeURIComponent('Enter your account email address.')}`);
  }
  const siteUrl = await getSiteUrl();
  const cookieStore = await cookies();
  cookieStore.set(AUTH_FLOW_COOKIE, 'recovery', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 30,
  });

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback`,
  });
  if (error) {
    cookieStore.delete(AUTH_FLOW_COOKIE);
    redirect(`/login?mode=recovery&error=${encodeURIComponent(error.message)}`);
  }
  redirect(`/login?mode=recovery&message=${encodeURIComponent('If an account exists for that email, a password reset link has been sent.')}`);
}

export async function updateRecoveredPassword(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(
      `/login?mode=recovery&error=${encodeURIComponent('Your password reset session expired. Request a new reset link below.')}`,
    );
  }

  const password = String(formData.get('password') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');
  if (password.length < 8) {
    redirect(
      `/auth/reset-password?error=${encodeURIComponent('Password must be at least 8 characters long.')}`,
    );
  }
  if (password !== confirmPassword) {
    redirect(
      `/auth/reset-password?error=${encodeURIComponent('New password and confirmation password do not match.')}`,
    );
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    redirect(`/auth/reset-password?error=${encodeURIComponent(error.message)}`);
  }

  const cookieStore = await cookies();
  cookieStore.delete(AUTH_FLOW_COOKIE);
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/auth/reset-password?status=success');
}
