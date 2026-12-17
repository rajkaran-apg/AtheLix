'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const schema = z.object({ organizationId: z.string().uuid() });

const profileDetailsSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(60, 'Display name must be 60 characters or fewer.'),
  discipline: z
    .string()
    .trim()
    .min(1, 'Enter your primary sport or game.')
    .max(80, 'Primary sport or game must be 80 characters or fewer.'),
  role: z
    .string()
    .trim()
    .min(1, 'Select your community role.')
    .max(60, 'Role must be 60 characters or fewer.'),
  location: z.string().trim().max(100, 'Location must be 100 characters or fewer.').optional().default(''),
  bio: z.string().trim().max(300, 'Bio must be 300 characters or fewer.').optional().default(''),
});

const avatarPathSchema = z
  .string()
  .trim()
  .max(255)
  .nullable();

export async function grantRosterConsent(formData: FormData) {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/settings?error=Choose%20an%20organization.');
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase
    .from('announcement_consents')
    .upsert(
      {
        player_id: user.id,
        organization_id: parsed.data.organizationId,
        consented_at: new Date().toISOString(),
        revoked_at: null,
      },
      { onConflict: 'player_id,organization_id' },
    );
  if (error) redirect('/settings?error=Consent%20could%20not%20be%20saved.');
  revalidatePath('/settings');
  revalidatePath(`/organizations/${parsed.data.organizationId}`);
  revalidatePath(`/organizations/${parsed.data.organizationId}/manage`);
  redirect('/settings?consent=granted');
}

export async function revokeRosterConsent(formData: FormData) {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/settings?error=Choose%20an%20organization.');
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase
    .from('announcement_consents')
    .update({ revoked_at: new Date().toISOString() })
    .eq('player_id', user.id)
    .eq('organization_id', parsed.data.organizationId)
    .is('revoked_at', null);
  if (error) redirect('/settings?error=Consent%20could%20not%20be%20revoked.');
  revalidatePath('/settings');
  revalidatePath('/home');
  revalidatePath(`/organizations/${parsed.data.organizationId}`);
  revalidatePath(`/organizations/${parsed.data.organizationId}/manage`);
  redirect('/settings?consent=revoked');
}

export async function updateEmailPreference(enabled: boolean): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: 'Backend is not configured.' };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in required.' };

  const { error } = await supabase
    .from('profiles')
    .update({ email_event_alerts: enabled, updated_at: new Date().toISOString() })
    .eq('id', user.id);

  if (error) return { ok: false, error: 'Could not save email preference.' };
  revalidatePath('/settings');
  return { ok: true };
}

export async function updateDiscoverabilityPrivacy(input: {
  isDiscoverable: boolean;
  allowNetworkingRequests: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: 'Backend is not configured.' };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in required.' };

  const { error } = await supabase
    .from('profiles')
    .update({
      is_discoverable: input.isDiscoverable,
      allow_networking_requests: input.allowNetworkingRequests,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (error) return { ok: false, error: 'Could not save privacy preferences.' };
  revalidatePath('/settings');
  revalidatePath('/network');
  revalidatePath('/organizations');
  return { ok: true };
}

export async function updateProfileDetails(input: {
  displayName: string;
  discipline: string;
  role: string;
  location?: string;
  bio?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const parsed = profileDetailsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Check your profile fields and try again.',
    };
  }

  const supabase = await createClient();
  if (!supabase) return { ok: false, error: 'Backend is not configured.' };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in required.' };

  const { error } = await supabase
    .from('profiles')
    .update({
      display_name: parsed.data.displayName,
      discipline: parsed.data.discipline,
      role: parsed.data.role,
      location: parsed.data.location || null,
      bio: parsed.data.bio || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (error) {
    return { ok: false, error: 'Could not save your profile details.' };
  }

  revalidatePath('/settings');
  revalidatePath('/home');
  revalidatePath('/network');
  revalidatePath(`/network/${user.id}`);
  revalidatePath('/organizations');
  return { ok: true };
}

export async function updateProfileAvatar(nextAvatarPath: string | null): Promise<{
  ok: boolean;
  avatarPath: string | null;
  error?: string;
}> {
  const parsed = avatarPathSchema.safeParse(nextAvatarPath);
  if (!parsed.success) {
    return { ok: false, avatarPath: null, error: 'Invalid avatar path.' };
  }

  const supabase = await createClient();
  if (!supabase) return { ok: false, avatarPath: null, error: 'Backend is not configured.' };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, avatarPath: null, error: 'Sign in required.' };

  const cleanNext = parsed.data ? parsed.data.replace(/^\/+/, '') : null;
  if (cleanNext) {
    if (cleanNext.includes('..') || !cleanNext.startsWith(`${user.id}/`)) {
      return { ok: false, avatarPath: null, error: 'Avatar path is outside your account folder.' };
    }
  }

  const { data: existing } = await supabase
    .from('profiles')
    .select('avatar_path')
    .eq('id', user.id)
    .maybeSingle();

  const { error } = await supabase
    .from('profiles')
    .update({
      avatar_path: cleanNext,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (error) {
    return { ok: false, avatarPath: existing?.avatar_path ?? null, error: 'Could not update your profile picture.' };
  }

  const oldPath = existing?.avatar_path;
  if (oldPath && oldPath !== cleanNext && oldPath.startsWith(`${user.id}/`)) {
    await supabase.storage.from('avatars').remove([oldPath]);
  }

  revalidatePath('/settings');
  revalidatePath('/home');
  revalidatePath('/network');
  revalidatePath(`/network/${user.id}`);
  revalidatePath('/organizations');
  return { ok: true, avatarPath: cleanNext };
}
