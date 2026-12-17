import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 20));
  const { data, error } = await supabase.from('notifications').select('id,organization_id,event_id,kind,title,body,read_at,created_at').eq('member_id', user.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
  if (error) return NextResponse.json({ error: 'query_failed' }, { status: 500 });
  return NextResponse.json({ data, nextCursor: data?.length === limit ? data[data.length - 1].created_at : null });
}

const readSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) });

export async function PATCH(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const parsed = readSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('member_id', user.id).in('id', parsed.data.ids).is('read_at', null);
  if (error) return NextResponse.json({ error: 'update_failed' }, { status: 500 });
  return NextResponse.json({ data: { markedRead: parsed.data.ids.length } });
}
