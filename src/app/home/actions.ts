'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const orgSchema = z.object({ organizationId: z.string().uuid() });

function safeReturnPath(raw: FormDataEntryValue | null, fallback = '/home') {
  const value = typeof raw === 'string' ? raw : '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return fallback;
}

export async function followOrganization(formData: FormData) {
  const parsed = orgSchema.safeParse({ organizationId: formData.get('organizationId') });
  const returnTo = safeReturnPath(formData.get('returnTo'));
  if (!parsed.success) redirect(`${returnTo}?error=${encodeURIComponent('Invalid organization.')}`);

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { error } = await supabase
    .from('organization_follows')
    .upsert(
      { member_id: user.id, organization_id: parsed.data.organizationId },
      { onConflict: 'member_id,organization_id', ignoreDuplicates: true },
    );

  if (error) {
    redirect(`${returnTo}?error=${encodeURIComponent('Could not follow this organization.')}`);
  }

  revalidatePath('/home');
  revalidatePath('/organizations');
  revalidatePath(`/organizations/${parsed.data.organizationId}`);
}

export async function unfollowOrganization(formData: FormData) {
  const parsed = orgSchema.safeParse({ organizationId: formData.get('organizationId') });
  const returnTo = safeReturnPath(formData.get('returnTo'));
  if (!parsed.success) redirect(`${returnTo}?error=${encodeURIComponent('Invalid organization.')}`);

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { error } = await supabase
    .from('organization_follows')
    .delete()
    .eq('member_id', user.id)
    .eq('organization_id', parsed.data.organizationId);

  if (error) {
    redirect(`${returnTo}?error=${encodeURIComponent('Could not unfollow this organization.')}`);
  }

  revalidatePath('/home');
  revalidatePath('/organizations');
  revalidatePath(`/organizations/${parsed.data.organizationId}`);
}

export async function signOut() {
  const supabase = await createClient();
  if (supabase) await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/login');
}
