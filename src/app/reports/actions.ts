'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getPlatformControls } from '@/lib/platform-controls';
import { createClient } from '@/lib/supabase/server';

const reportSchema = z.object({
  targetType: z.enum(['member', 'member_post', 'org_post', 'event', 'organization']),
  targetId: z.string().uuid(),
  reason: z.string().trim().min(3).max(1000),
});

function safeReturnPath(raw: FormDataEntryValue | null, fallback = '/home') {
  const value = typeof raw === 'string' ? raw : '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return fallback;
}

export async function submitContentReport(formData: FormData) {
  const returnTo = safeReturnPath(formData.get('returnTo'));
  const parsed = reportSchema.safeParse({
    targetType: formData.get('targetType'),
    targetId: formData.get('targetId'),
    reason: formData.get('reason'),
  });
  if (!parsed.success) {
    redirect(`${returnTo}?error=${encodeURIComponent('Provide a clear reason (at least 3 characters) to submit a report.')}`);
  }

  const supabase = await createClient();
  if (!supabase) redirect('/setup');

  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect(`${returnTo}?error=${encodeURIComponent('Platform is in maintenance read-only mode.')}`);
  }

  const { error } = await supabase.from('content_reports').insert({
    reporter_id: user.id,
    target_type: parsed.data.targetType,
    target_id: parsed.data.targetId,
    reason: parsed.data.reason,
  });

  if (error) {
    redirect(`${returnTo}?error=${encodeURIComponent('Could not submit your report right now.')}`);
  }

  revalidatePath('/admin');
  redirect(`${returnTo}?reported=1`);
}
