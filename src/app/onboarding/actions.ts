'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function saveProfile(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const displayName = String(formData.get('displayName') || '').trim();
  const discipline = String(formData.get('discipline') || '').trim();
  const role = String(formData.get('role') || '').trim();
  const location = String(formData.get('location') || '').trim();
  const bio = String(formData.get('bio') || '').trim();
  if (displayName.length < 2 || displayName.length > 60 || !discipline || !role) redirect('/onboarding?error=Please%20complete%20the%20required%20fields.');
  const { error } = await supabase.from('profiles').upsert({
    id: user.id, display_name: displayName, discipline, role, location: location || null,
    bio: bio || null, onboarding_completed: true,
  });
  if (error) redirect('/onboarding?error=We%20could%20not%20save%20your%20profile.%20Please%20try%20again.');
  revalidatePath('/', 'layout');
  redirect('/home');
}
