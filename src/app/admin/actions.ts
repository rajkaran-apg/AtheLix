'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const controlSchema = z.object({
  controlKey: z.enum([
    'maintenance_mode',
    'signups_paused',
    'publishing_paused',
    'notifications_paused',
  ]),
  enabled: z.enum(['true', 'false']),
  reason: z
    .string()
    .trim()
    .min(3, 'Enter an audit reason of at least 3 characters.')
    .max(500),
});

const orgSuspensionSchema = z.object({
  organizationId: z.string().uuid(),
  suspend: z.enum(['true', 'false']),
  reason: z
    .string()
    .trim()
    .min(3, 'Enter an audit reason of at least 3 characters.')
    .max(500),
});

const memberSuspensionSchema = z.object({
  memberId: z.string().uuid(),
  suspend: z.enum(['true', 'false']),
  reason: z
    .string()
    .trim()
    .min(3, 'Enter an audit reason of at least 3 characters.')
    .max(500),
});

const reportDecisionSchema = z.object({
  reportId: z.string().uuid(),
  decision: z.enum(['dismissed', 'actioned']),
  note: z
    .string()
    .trim()
    .min(3, 'Enter a review reason of at least 3 characters.')
    .max(500),
});

const athleteClaimSchema = z.object({
  claimId: z.string().uuid(),
  approve: z.enum(['yes', 'no']),
  note: z.string().trim().max(500).optional(),
});

const moderatorDelegationSchema = z.object({
  memberId: z.string().uuid('Select a valid member.'),
  reason: z
    .string()
    .trim()
    .min(3, 'Enter an audit reason of at least 3 characters.')
    .max(500),
});

async function requirePlatformAdmin() {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: isAdmin } = await supabase.rpc('is_platform_admin');
  if (!isAdmin) redirect('/home');

  if (process.env.ADMIN_REQUIRE_MFA === 'true') {
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalData?.currentLevel !== 'aal2') {
      redirect('/admin?error=Multi-factor%20authentication%20(AAL2)%20is%20required%20for%20admin%20actions.%20Enroll%20and%20verify%20MFA%20in%20Settings.');
    }
  }

  return { supabase, user };
}

async function requireMainAdmin() {
  const ctx = await requirePlatformAdmin();
  const { data: isMain, error } = await ctx.supabase.rpc('is_main_admin');
  if (error || !isMain) {
    redirect('/admin?error=Only%20the%20Main%20Administrator%20can%20perform%20this%20action.');
  }
  return ctx;
}

function revalidateAdminSurfaces(extraPaths: string[] = []) {
  revalidatePath('/admin');
  revalidatePath('/admin/organizations');
  revalidatePath('/home');
  revalidatePath('/organizations');
  revalidatePath('/network');
  revalidatePath('/notifications');
  revalidatePath('/settings');
  for (const path of extraPaths) {
    revalidatePath(path);
  }
}

export async function togglePlatformControl(formData: FormData) {
  const { supabase } = await requireMainAdmin();

  const parsed = controlSchema.safeParse({
    controlKey: formData.get('controlKey'),
    enabled: formData.get('enabled'),
    reason: formData.get('reason'),
  });
  if (!parsed.success) {
    redirect(`/admin?tab=controls&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Invalid control change.')}`);
  }

  const { error } = await supabase.rpc('set_platform_control', {
    control_key: parsed.data.controlKey,
    enabled: parsed.data.enabled === 'true',
    reason: parsed.data.reason,
  });

  if (error) {
    redirect(`/admin?tab=controls&error=${encodeURIComponent(error.message || 'Could not update platform control.')}`);
  }

  updateTag('platform-controls');
  revalidateAdminSurfaces(['/login', '/signup']);
  redirect('/admin?tab=controls&saved=control');
}

export async function toggleOrganizationSuspension(formData: FormData) {
  const { supabase } = await requirePlatformAdmin();

  const parsed = orgSuspensionSchema.safeParse({
    organizationId: formData.get('organizationId'),
    suspend: formData.get('suspend'),
    reason: formData.get('reason'),
  });
  if (!parsed.success) {
    redirect(`/admin?tab=directory&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Invalid organization suspension input.')}`);
  }

  const { error } = await supabase.rpc('set_organization_suspension', {
    target_org: parsed.data.organizationId,
    suspend: parsed.data.suspend === 'true',
    reason: parsed.data.reason,
  });

  if (error) {
    redirect(`/admin?tab=directory&error=${encodeURIComponent(error.message || 'Could not update organization status.')}`);
  }

  revalidateAdminSurfaces([`/organizations/${parsed.data.organizationId}`]);
  redirect('/admin?tab=directory&saved=organization');
}

export async function toggleMemberSuspension(formData: FormData) {
  const { supabase, user } = await requirePlatformAdmin();

  const parsed = memberSuspensionSchema.safeParse({
    memberId: formData.get('memberId'),
    suspend: formData.get('suspend'),
    reason: formData.get('reason'),
  });
  if (!parsed.success) {
    redirect(`/admin?tab=directory&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Invalid member suspension input.')}`);
  }

  if (parsed.data.memberId === user.id) {
    redirect('/admin?tab=directory&error=You%20cannot%20suspend%20your%20own%20administrator%20account.');
  }

  const { error } = await supabase.rpc('set_member_suspension', {
    target_member: parsed.data.memberId,
    suspend: parsed.data.suspend === 'true',
    reason: parsed.data.reason,
  });

  if (error) {
    redirect(`/admin?tab=directory&error=${encodeURIComponent(error.message || 'Could not update member status.')}`);
  }

  revalidateAdminSurfaces([`/network/${parsed.data.memberId}`]);
  redirect('/admin?tab=directory&saved=member');
}

export async function resolveContentReportAction(formData: FormData) {
  const { supabase } = await requirePlatformAdmin();

  const parsed = reportDecisionSchema.safeParse({
    reportId: formData.get('reportId'),
    decision: formData.get('decision'),
    note: formData.get('note'),
  });
  if (!parsed.success) {
    redirect(`/admin?tab=queues&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Invalid report review input.')}`);
  }

  const { error } = await supabase.rpc('resolve_content_report', {
    target_report: parsed.data.reportId,
    decision: parsed.data.decision,
    note: parsed.data.note,
  });

  if (error) {
    redirect(`/admin?tab=queues&error=${encodeURIComponent(error.message || 'Could not resolve content report.')}`);
  }

  revalidateAdminSurfaces();
  redirect('/admin?tab=queues&saved=report');
}

export async function reviewAthleteClaimAction(formData: FormData) {
  const { supabase } = await requirePlatformAdmin();

  const parsed = athleteClaimSchema.safeParse({
    claimId: formData.get('claimId'),
    approve: formData.get('approve'),
    note: formData.get('note') ?? '',
  });
  if (!parsed.success) {
    redirect('/admin?tab=queues&error=Invalid%20athlete%20claim%20review%20request.');
  }

  const { error } = await supabase.rpc('review_athlete_claim', {
    target_claim: parsed.data.claimId,
    approve: parsed.data.approve === 'yes',
    note: parsed.data.note || null,
  });

  if (error) {
    redirect(`/admin?tab=queues&error=${encodeURIComponent(error.message || 'Could not review athlete claim.')}`);
  }

  revalidateAdminSurfaces();
  redirect('/admin?tab=queues&saved=athlete-claim');
}

export async function grantModeratorAction(formData: FormData) {
  const { supabase, user } = await requireMainAdmin();

  const parsed = moderatorDelegationSchema.safeParse({
    memberId: formData.get('memberId'),
    reason: formData.get('reason'),
  });
  if (!parsed.success) {
    redirect(`/admin?tab=admins&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Invalid moderator appointment input.')}`);
  }

  if (parsed.data.memberId === user.id) {
    redirect('/admin?tab=admins&error=You%20are%20already%20the%20Main%20Administrator.');
  }

  const { error } = await supabase.rpc('grant_platform_moderator', {
    target_member: parsed.data.memberId,
    reason: parsed.data.reason,
  });

  if (error) {
    redirect(`/admin?tab=admins&error=${encodeURIComponent(error.message || 'Could not appoint delegated moderator.')}`);
  }

  revalidateAdminSurfaces();
  redirect('/admin?tab=admins&saved=admin-granted');
}

export async function revokeModeratorAction(formData: FormData) {
  const { supabase, user } = await requireMainAdmin();

  const parsed = moderatorDelegationSchema.safeParse({
    memberId: formData.get('memberId'),
    reason: formData.get('reason'),
  });
  if (!parsed.success) {
    redirect(`/admin?tab=admins&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Invalid moderator removal input.')}`);
  }

  if (parsed.data.memberId === user.id) {
    redirect('/admin?tab=admins&error=The%20Main%20Administrator%20cannot%20revoke%20themselves.');
  }

  const { error } = await supabase.rpc('revoke_platform_moderator', {
    target_member: parsed.data.memberId,
    reason: parsed.data.reason,
  });

  if (error) {
    redirect(`/admin?tab=admins&error=${encodeURIComponent(error.message || 'Could not revoke delegated moderator.')}`);
  }

  revalidateAdminSurfaces();
  redirect('/admin?tab=admins&saved=admin-revoked');
}
