import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 20));
  const cursor = url.searchParams.get('cursor');
  const orgType = url.searchParams.get('type');
  const claimStatus = url.searchParams.get('claimStatus');

  let query = supabase
    .from('organizations')
    .select(
      'id,name,slug,sport_or_game,organization_type,claim_status,description,location,website_url,source_url,last_verified_at,created_at',
    )
    .eq('is_listed', true)
    .eq('is_suspended', false)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (orgType) query = query.eq('organization_type', orgType);
  if (claimStatus) query = query.eq('claim_status', claimStatus);
  if (cursor) query = query.lt('created_at', cursor);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: 'query_failed' }, { status: 500 });
  return NextResponse.json({
    data,
    nextCursor: data?.length === limit ? data[data.length - 1].created_at : null,
  });
}
