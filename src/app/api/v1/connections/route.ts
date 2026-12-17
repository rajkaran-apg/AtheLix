import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPlatformControls } from '@/lib/platform-controls';
import { createClient } from '@/lib/supabase/server';

const createSchema = z.object({ recipientId: z.string().uuid() });
const patchSchema = z.object({
  connectionId: z.string().uuid(),
  action: z.enum(['accept', 'decline', 'cancel']),
});
const deleteSchema = z.object({ connectionId: z.string().uuid() });

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const { data, error } = await supabase
    .from('member_connections')
    .select('id,requester_id,recipient_id,status,created_at,updated_at')
    .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`)
    .order('updated_at', { ascending: false });

  if (error) return NextResponse.json({ error: 'query_failed' }, { status: 500 });
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (controls.maintenance_mode) return NextResponse.json({ error: 'maintenance_mode' }, { status: 503 });

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.recipientId === user.id) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('member_connections')
    .insert({
      requester_id: user.id,
      recipient_id: parsed.data.recipientId,
      status: 'pending',
    })
    .select('id,requester_id,recipient_id,status,created_at,updated_at')
    .single();

  if (error) return NextResponse.json({ error: 'request_failed' }, { status: 400 });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (controls.maintenance_mode) return NextResponse.json({ error: 'maintenance_mode' }, { status: 503 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });

  const nextStatus =
    parsed.data.action === 'accept'
      ? 'accepted'
      : parsed.data.action === 'decline'
        ? 'declined'
        : 'cancelled';

  const query = supabase
    .from('member_connections')
    .update({ status: nextStatus })
    .eq('id', parsed.data.connectionId)
    .eq('status', 'pending');

  const scoped =
    parsed.data.action === 'cancel'
      ? query.eq('requester_id', user.id)
      : query.eq('recipient_id', user.id);

  const { data, error } = await scoped.select('id,requester_id,recipient_id,status,updated_at').maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'update_failed' }, { status: 400 });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });

  const { error } = await supabase
    .from('member_connections')
    .delete()
    .eq('id', parsed.data.connectionId)
    .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`);

  if (error) return NextResponse.json({ error: 'delete_failed' }, { status: 400 });
  return NextResponse.json({ data: { removed: true } });
}
