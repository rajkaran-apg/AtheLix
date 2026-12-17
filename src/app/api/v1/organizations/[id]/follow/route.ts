import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await params;
  const { error } = await supabase.from('organization_follows').upsert({ member_id: user.id, organization_id: id }, { onConflict: 'member_id,organization_id', ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: 'follow_failed' }, { status: 400 });
  return NextResponse.json({ data: { organizationId: id, following: true } }, { status: 201 });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await params;
  const { error } = await supabase.from('organization_follows').delete().eq('member_id', user.id).eq('organization_id', id);
  if (error) return NextResponse.json({ error: 'unfollow_failed' }, { status: 400 });
  return NextResponse.json({ data: { organizationId: id, following: false } });
}
