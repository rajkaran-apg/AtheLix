import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function IndexPage() {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: profile } = await supabase.from('profiles').select('onboarding_completed').eq('id', user.id).maybeSingle();
  redirect(profile?.onboarding_completed ? '/home' : '/onboarding');
}
