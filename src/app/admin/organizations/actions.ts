'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const reviewSchema = z.object({
  requestId: z.string().uuid(),
  approve: z.enum(['yes', 'no']),
  note: z.string().trim().max(500).optional(),
  returnTo: z.enum(['/admin', '/admin/organizations']).optional(),
});

export async function reviewOrganizationRequest(formData: FormData) {
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/admin/organizations?error=Invalid%20review%20request.');
  const dest = parsed.data.returnTo ?? '/admin/organizations';

  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: isAdmin } = await supabase.rpc('is_platform_admin');
  if (!isAdmin) redirect('/home');

  if (process.env.ADMIN_REQUIRE_MFA === 'true') {
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalData?.currentLevel !== 'aal2') {
      redirect(`${dest}?error=${encodeURIComponent('Multi-factor authentication (AAL2) is required to review organization requests.')}`);
    }
  }

  const { error } = await supabase.rpc('review_organization_request', {
    target_request: parsed.data.requestId,
    approve: parsed.data.approve === 'yes',
    note: parsed.data.note || null,
  });
  if (error) {
    redirect(
      `${dest}?error=${encodeURIComponent(
        error.code === '23505'
          ? 'That organization address is already taken. Ask the requester to submit a different name.'
          : error.message || 'This request could not be reviewed.'
      )}`
    );
  }
  revalidatePath('/admin');
  revalidatePath('/admin/organizations');
  revalidatePath('/organizations');
  revalidatePath('/home');
  revalidatePath('/notifications');
  redirect(dest === '/admin' ? '/admin?tab=queues&saved=org-request' : '/admin/organizations?reviewed=1');
}
