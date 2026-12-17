'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getPlatformControls } from '@/lib/platform-controls';
import { createClient } from '@/lib/supabase/server';

const requestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  sportOrGame: z.string().trim().min(2).max(80),
  organizationType: z.enum(['government', 'club', 'league', 'team', 'esports']).default('club'),
  websiteUrl: z.string().trim().max(300).optional().default(''),
  description: z.string().trim().max(1000).optional().default(''),
  location: z.string().trim().max(100).optional().default(''),
});

const orgClaimSchema = z.object({
  organizationId: z.string().uuid(),
  websiteUrl: z.string().trim().max(300).optional().default(''),
  evidenceNote: z.string().trim().min(5).max(1000),
});

const athleteClaimSchema = z.object({
  athleteListingId: z.string().uuid(),
  proofUrl: z.string().trim().max(300).optional().default(''),
  note: z.string().trim().min(5).max(1000),
});

function isValidHttpUrlOrEmpty(raw: string): string | null | false {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.toString();
  } catch {
    return false;
  }
}

export async function submitOrganizationRequest(formData: FormData) {
  const parsed = requestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirect('/organizations/request?error=Check%20the%20required%20fields.');
  }

  const normalizedUrl = isValidHttpUrlOrEmpty(parsed.data.websiteUrl);
  if (normalizedUrl === false) {
    redirect('/organizations/request?error=Enter%20a%20valid%20https%20website%20URL.');
  }

  const supabase = await createClient();
  if (!supabase) redirect('/setup');

  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect('/organizations/request?error=Platform%20is%20in%20maintenance%20read-only%20mode.');
  }

  const slug = parsed.data.name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  if (!slug) {
    redirect('/organizations/request?error=Use%20a%20name%20that%20can%20form%20a%20public%20web%20address.');
  }

  const { error } = await supabase.from('organization_requests').insert({
    requester_id: user.id,
    request_kind: 'new_listing',
    requested_name: parsed.data.name,
    requested_slug: slug,
    sport_or_game: parsed.data.sportOrGame,
    organization_type: parsed.data.organizationType,
    requested_website_url: normalizedUrl,
    description: parsed.data.description || null,
    location: parsed.data.location || null,
  });

  if (error) {
    redirect(
      `/organizations/request?error=${encodeURIComponent(
        error.code === '23505'
          ? 'You already have a request for this organization awaiting review.'
          : 'Your request could not be submitted. Please check the details and try again.',
      )}`,
    );
  }

  revalidatePath('/organizations/request');
  revalidatePath('/admin/organizations');
  redirect('/organizations/request?submitted=1');
}

export async function submitOrganizationClaim(formData: FormData) {
  const parsed = orgClaimSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirect('/organizations?error=Provide%20verification%20details%20(at%20least%205%20characters)%20to%20claim%20an%20organization.');
  }

  const normalizedUrl = isValidHttpUrlOrEmpty(parsed.data.websiteUrl);
  if (normalizedUrl === false) {
    redirect('/organizations?error=Enter%20a%20valid%20https%20website%20URL.');
  }

  const supabase = await createClient();
  if (!supabase) redirect('/setup');

  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect('/organizations?error=Platform%20is%20in%20maintenance%20read-only%20mode.');
  }

  const { data: org } = await supabase
    .from('organizations')
    .select('id,name,slug,sport_or_game,organization_type,claim_status,location,description,website_url')
    .eq('id', parsed.data.organizationId)
    .maybeSingle();

  if (!org || org.claim_status !== 'unclaimed') {
    redirect('/organizations?error=Only%20unclaimed%20organization%20listings%20can%20be%20claimed.');
  }

  const { error } = await supabase.from('organization_requests').insert({
    requester_id: user.id,
    request_kind: 'claim',
    target_organization_id: org.id,
    requested_name: org.name,
    requested_slug: org.slug,
    sport_or_game: org.sport_or_game,
    organization_type: org.organization_type,
    requested_website_url: normalizedUrl || org.website_url,
    description: org.description,
    location: org.location,
    evidence_note: parsed.data.evidenceNote,
  });

  if (error) {
    redirect(
      `/organizations?error=${encodeURIComponent(
        error.code === '23505'
          ? 'You already have a pending claim request for this organization.'
          : 'Could not submit organization claim request.',
      )}`,
    );
  }

  revalidatePath('/organizations');
  revalidatePath(`/organizations/${org.id}`);
  revalidatePath('/organizations/request');
  revalidatePath('/admin/organizations');
  redirect('/organizations?claimed=pending');
}

export async function submitAthleteClaim(formData: FormData) {
  const parsed = athleteClaimSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirect('/organizations?tab=people&error=Provide%20verification%20notes%20(at%20least%205%20characters)%20to%20claim%20this%20listing.');
  }

  const normalizedUrl = isValidHttpUrlOrEmpty(parsed.data.proofUrl);
  if (normalizedUrl === false) {
    redirect('/organizations?tab=people&error=Enter%20a%20valid%20https%20verification%20URL.');
  }

  const supabase = await createClient();
  if (!supabase) redirect('/setup');

  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode) {
    redirect('/organizations?tab=people&error=Platform%20is%20in%20maintenance%20read-only%20mode.');
  }

  const { error } = await supabase.from('athlete_claim_requests').insert({
    athlete_listing_id: parsed.data.athleteListingId,
    requester_id: user.id,
    proof_url: normalizedUrl,
    note: parsed.data.note,
  });

  if (error) {
    redirect(
      `/organizations?tab=people&error=${encodeURIComponent(
        error.code === '23505'
          ? 'You already have a pending claim request for this athlete profile.'
          : 'Could not submit athlete profile claim.',
      )}`,
    );
  }

  revalidatePath('/organizations');
  revalidatePath('/admin');
  redirect('/organizations?tab=people&claimed=athlete');
}
