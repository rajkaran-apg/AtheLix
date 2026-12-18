import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type RawSearchParams = Record<string, string | string[] | undefined>;

function buildCallbackForwardQuery(params: RawSearchParams): string | null {
  const hasAuthParam = Boolean(
    params.code || params.token_hash || params.error || params.error_description,
  );
  if (!hasAuthParam) return null;

  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') qs.set(key, value);
    else if (Array.isArray(value) && value[0]) qs.set(key, value[0]);
  }
  return qs.toString();
}

export default async function IndexPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const forwardQuery = buildCallbackForwardQuery(params);
  if (forwardQuery) {
    redirect(`/auth/callback?${forwardQuery}`);
  }

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_completed')
    .eq('id', user.id)
    .maybeSingle();
  redirect(profile?.onboarding_completed ? '/home' : '/onboarding');
}
