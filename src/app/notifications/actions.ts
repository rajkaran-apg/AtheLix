'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const singleSchema = z.object({ notificationId: z.string().uuid() });

export async function markAllNotificationsRead() {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('member_id', user.id)
    .is('read_at', null);

  if (error) {
    redirect(`/notifications?error=${encodeURIComponent('Could not update notification status.')}`);
  }

  revalidatePath('/notifications');
  revalidatePath('/home');
}

export async function markNotificationRead(formData: FormData) {
  const parsed = singleSchema.safeParse({ notificationId: formData.get('notificationId') });
  if (!parsed.success) redirect('/notifications');

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('member_id', user.id)
    .eq('id', parsed.data.notificationId)
    .is('read_at', null);

  revalidatePath('/notifications');
  revalidatePath('/home');
}
