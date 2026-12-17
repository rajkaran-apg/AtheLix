'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { parseSubmittedAttachments } from '@/lib/attachments';
import { getPlatformControls } from '@/lib/platform-controls';
import { createClient } from '@/lib/supabase/server';

const recipientSchema = z.object({ recipientId: z.string().uuid() });
const connectionSchema = z.object({ connectionId: z.string().uuid() });
const blockSchema = z.object({ targetUserId: z.string().uuid() });
const memberPostSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  audience: z.enum(['connections', 'public', 'private']).default('connections'),
});

function safeReturnPath(raw: FormDataEntryValue | null, fallback = '/network') {
  const value = typeof raw === 'string' ? raw : '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return fallback;
}

function withStatus(path: string, key: string, value: string) {
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}${key}=${encodeURIComponent(value)}`;
}

export async function sendConnectionRequest(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = recipientSchema.safeParse({ recipientId: formData.get('recipientId') });
  if (!parsed.success) redirect(withStatus(returnTo, 'error', 'Invalid member selection.'));

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect(withStatus(returnTo, 'error', 'Platform is in maintenance read-only mode.'));
  }
  if (parsed.data.recipientId === user.id) {
    redirect(withStatus(returnTo, 'error', 'You cannot send a connection request to yourself.'));
  }

  const { data: targetProfile } = await supabase
    .from('profiles')
    .select('id,onboarding_completed,allow_networking_requests,is_suspended')
    .eq('id', parsed.data.recipientId)
    .maybeSingle();

  if (!targetProfile || !targetProfile.onboarding_completed || targetProfile.is_suspended) {
    redirect(withStatus(returnTo, 'error', 'That member profile is not available for networking.'));
  }
  if (!targetProfile.allow_networking_requests) {
    redirect(withStatus(returnTo, 'error', 'This member has paused incoming networking requests.'));
  }

  const { error } = await supabase.from('member_connections').insert({
    requester_id: user.id,
    recipient_id: parsed.data.recipientId,
    status: 'pending',
  });

  if (error) {
    redirect(
      withStatus(
        returnTo,
        'error',
        error.code === '23505'
          ? 'A connection or pending request already exists with this member.'
          : 'Could not send connection request.',
      ),
    );
  }

  revalidatePath('/network');
  revalidatePath('/organizations');
  revalidatePath(`/network/${parsed.data.recipientId}`);
  revalidatePath('/home');
  redirect(withStatus(returnTo, 'requested', 'sent'));
}

export async function acceptConnectionRequest(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = connectionSchema.safeParse({ connectionId: formData.get('connectionId') });
  if (!parsed.success) redirect(withStatus(returnTo, 'error', 'Invalid connection request.'));

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect(withStatus(returnTo, 'error', 'Platform is in maintenance read-only mode.'));
  }

  const { error } = await supabase
    .from('member_connections')
    .update({ status: 'accepted' })
    .eq('id', parsed.data.connectionId)
    .eq('recipient_id', user.id)
    .eq('status', 'pending');

  if (error) redirect(withStatus(returnTo, 'error', 'Could not accept connection request.'));

  revalidatePath('/network');
  revalidatePath('/organizations');
  revalidatePath('/home');
  redirect(withStatus(returnTo, 'network', 'accepted'));
}

export async function declineConnectionRequest(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = connectionSchema.safeParse({ connectionId: formData.get('connectionId') });
  if (!parsed.success) redirect(withStatus(returnTo, 'error', 'Invalid connection request.'));

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect(withStatus(returnTo, 'error', 'Platform is in maintenance read-only mode.'));
  }

  const { error } = await supabase
    .from('member_connections')
    .update({ status: 'declined' })
    .eq('id', parsed.data.connectionId)
    .eq('recipient_id', user.id)
    .eq('status', 'pending');

  if (error) redirect(withStatus(returnTo, 'error', 'Could not decline connection request.'));

  revalidatePath('/network');
  revalidatePath('/organizations');
  redirect(withStatus(returnTo, 'network', 'declined'));
}

export async function cancelConnectionRequest(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = connectionSchema.safeParse({ connectionId: formData.get('connectionId') });
  if (!parsed.success) redirect(withStatus(returnTo, 'error', 'Invalid connection request.'));

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect(withStatus(returnTo, 'error', 'Platform is in maintenance read-only mode.'));
  }

  const { error } = await supabase
    .from('member_connections')
    .update({ status: 'cancelled' })
    .eq('id', parsed.data.connectionId)
    .eq('requester_id', user.id)
    .eq('status', 'pending');

  if (error) redirect(withStatus(returnTo, 'error', 'Could not cancel connection request.'));

  revalidatePath('/network');
  revalidatePath('/organizations');
  redirect(withStatus(returnTo, 'network', 'cancelled'));
}

export async function removeConnection(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = connectionSchema.safeParse({ connectionId: formData.get('connectionId') });
  if (!parsed.success) redirect(withStatus(returnTo, 'error', 'Invalid connection.'));

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect(withStatus(returnTo, 'error', 'Platform is in maintenance read-only mode.'));
  }

  const { error } = await supabase
    .from('member_connections')
    .delete()
    .eq('id', parsed.data.connectionId)
    .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`);

  if (error) redirect(withStatus(returnTo, 'error', 'Could not remove connection.'));

  revalidatePath('/network');
  revalidatePath('/organizations');
  revalidatePath('/home');
  redirect(withStatus(returnTo, 'network', 'removed'));
}

export async function blockMember(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = blockSchema.safeParse({ targetUserId: formData.get('targetUserId') });
  if (!parsed.success) redirect(withStatus(returnTo, 'error', 'Invalid member.'));

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (parsed.data.targetUserId === user.id) {
    redirect(withStatus(returnTo, 'error', 'You cannot block yourself.'));
  }

  const { error } = await supabase
    .from('member_blocks')
    .upsert({ blocker_id: user.id, blocked_id: parsed.data.targetUserId }, { onConflict: 'blocker_id,blocked_id' });

  if (error) redirect(withStatus(returnTo, 'error', 'Could not block member.'));

  revalidatePath('/network');
  revalidatePath('/organizations');
  revalidatePath('/home');
  revalidatePath(`/network/${parsed.data.targetUserId}`);
  redirect(withStatus(returnTo, 'network', 'blocked'));
}

export async function unblockMember(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = blockSchema.safeParse({ targetUserId: formData.get('targetUserId') });
  if (!parsed.success) redirect(withStatus(returnTo, 'error', 'Invalid member.'));

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { error } = await supabase
    .from('member_blocks')
    .delete()
    .eq('blocker_id', user.id)
    .eq('blocked_id', parsed.data.targetUserId);

  if (error) redirect(withStatus(returnTo, 'error', 'Could not unblock member.'));

  revalidatePath('/network');
  revalidatePath('/organizations');
  revalidatePath(`/network/${parsed.data.targetUserId}`);
  redirect(withStatus(returnTo, 'network', 'unblocked'));
}

export async function createMemberPost(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'), '/home');
  const parsed = memberPostSchema.safeParse({
    body: formData.get('body'),
    audience: formData.get('audience') || 'connections',
  });
  if (!parsed.success) {
    redirect(withStatus(returnTo, 'error', 'Write between 1 and 2000 characters for your post.'));
  }

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode || controls.publishing_paused) {
    redirect(withStatus(returnTo, 'error', 'Post publishing is temporarily paused by platform administrators.'));
  }

  const parsedAttachments = parseSubmittedAttachments(
    formData.get('attachmentsJson'),
    `member/${user.id}/`,
  );
  if (!parsedAttachments.ok) {
    redirect(withStatus(returnTo, 'error', parsedAttachments.error));
  }

  const { error } = await supabase.from('member_posts').insert({
    author_id: user.id,
    body: parsed.data.body,
    audience: parsed.data.audience,
    attachments: parsedAttachments.attachments,
    status: 'published',
  });

  if (error) {
    redirect(withStatus(returnTo, 'error', 'Could not publish your update right now.'));
  }

  revalidatePath('/home');
  revalidatePath('/network');
  revalidatePath(`/network/${user.id}`);
  redirect(withStatus(returnTo, 'posted', '1'));
}
