'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { parseSubmittedAttachments } from '@/lib/attachments';
import { getPlatformControls } from '@/lib/platform-controls';
import { createClient } from '@/lib/supabase/server';

const postSchema = z.object({ organizationId: z.string().uuid(), body: z.string().trim().min(1).max(5000) });
const eventSchema = z.object({ organizationId: z.string().uuid(), title: z.string().trim().min(2).max(160), description: z.string().trim().max(5000), startsAt: z.string().min(1), endsAt: z.string().min(1), timeZone: z.string().min(1).max(80), location: z.string().trim().max(200) });
const rosterSchema = z.object({ organizationId: z.string().uuid(), playerId: z.string().uuid(), message: z.string().trim().max(1000) });

async function requireEditor(organizationId: string, tab: 'post' | 'event' | 'roster') {
  const supabase = await createClient();
  if (!supabase) redirect('/setup');
  const [{ data: { user } }, controls] = await Promise.all([
    supabase.auth.getUser(),
    getPlatformControls(supabase),
  ]);
  if (!user) redirect('/login');
  if (controls.maintenance_mode || controls.publishing_paused) {
    redirect(`/organizations/${organizationId}/manage?tab=${tab}&error=${encodeURIComponent('Publishing is temporarily paused by platform administrators.')}`);
  }
  const { data: membership } = await supabase.from('organization_members').select('role').eq('organization_id', organizationId).eq('member_id', user.id).maybeSingle();
  if (!membership) redirect(`/organizations/${organizationId}`);
  return { supabase, user };
}

export async function publishPost(formData: FormData) {
  const parsed = postSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/organizations/${String(formData.get('organizationId'))}/manage?tab=post&error=Check%20the%20post%20text.`);
  const { supabase, user } = await requireEditor(parsed.data.organizationId, 'post');
  const parsedAttachments = parseSubmittedAttachments(
    formData.get('attachmentsJson'),
    `org/${parsed.data.organizationId}/`,
  );
  if (!parsedAttachments.ok) {
    redirect(
      `/organizations/${parsed.data.organizationId}/manage?tab=post&error=${encodeURIComponent(parsedAttachments.error)}`,
    );
  }
  const { error } = await supabase.from('posts').insert({
    organization_id: parsed.data.organizationId,
    author_id: user.id,
    body: parsed.data.body,
    attachments: parsedAttachments.attachments,
    status: 'published',
    published_at: new Date().toISOString(),
  });
  if (error) redirect(`/organizations/${parsed.data.organizationId}/manage?tab=post&error=The%20post%20could%20not%20be%20published.`);
  revalidatePath('/home');
  revalidatePath(`/organizations/${parsed.data.organizationId}`);
  redirect(`/organizations/${parsed.data.organizationId}/manage?posted=1&tab=post`);
}

export async function publishEvent(formData: FormData) {
  const parsed = eventSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/organizations/${String(formData.get('organizationId'))}/manage?tab=event&error=Check%20the%20event%20details.`);
  const start = parseZonedDateTime(parsed.data.startsAt, parsed.data.timeZone);
  const end = parseZonedDateTime(parsed.data.endsAt, parsed.data.timeZone);
  if (!start || !end || end <= start || start <= new Date()) redirect(`/organizations/${parsed.data.organizationId}/manage?tab=event&error=Choose%20a%20valid%20future%20event%20time%20where%20end%20is%20after%20start.`);
  const { supabase, user } = await requireEditor(parsed.data.organizationId, 'event');
  const { error } = await supabase.from('events').insert({ organization_id: parsed.data.organizationId, author_id: user.id, title: parsed.data.title, description: parsed.data.description || null, starts_at: start.toISOString(), ends_at: end.toISOString(), time_zone: parsed.data.timeZone, location: parsed.data.location || null, status: 'published' });
  if (error) redirect(`/organizations/${parsed.data.organizationId}/manage?tab=event&error=The%20event%20could%20not%20be%20published.`);
  revalidatePath('/home');
  revalidatePath('/notifications');
  revalidatePath(`/organizations/${parsed.data.organizationId}`);
  redirect(`/organizations/${parsed.data.organizationId}/manage?event=1&tab=event`);
}

export async function announcePlayer(formData: FormData) {
  const parsed = rosterSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/organizations/${String(formData.get('organizationId'))}/manage?tab=roster&error=Choose%20a%20consenting%20player.`);
  const { supabase, user } = await requireEditor(parsed.data.organizationId, 'roster');
  const { data: consent } = await supabase.from('announcement_consents').select('player_id').eq('organization_id', parsed.data.organizationId).eq('player_id', parsed.data.playerId).is('revoked_at', null).maybeSingle();
  if (!consent) redirect(`/organizations/${parsed.data.organizationId}/manage?tab=roster&error=That%20player%20has%20not%20granted%20active%20consent.`);
  const { error } = await supabase.from('player_announcements').insert({ organization_id: parsed.data.organizationId, player_id: parsed.data.playerId, author_id: user.id, message: parsed.data.message || null, status: 'published' });
  if (error) redirect(`/organizations/${parsed.data.organizationId}/manage?tab=roster&error=The%20announcement%20could%20not%20be%20published.`);
  revalidatePath('/home');
  revalidatePath('/notifications');
  revalidatePath(`/organizations/${parsed.data.organizationId}`);
  redirect(`/organizations/${parsed.data.organizationId}/manage?player=1&tab=roster`);
}

function parseZonedDateTime(value: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const desired = Date.UTC(y, mo - 1, d, h, mi);
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  try {
    const offsetAt = (instant: number) => {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
      return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) - Math.floor(instant / 1000) * 1000;
    };
    let instant = desired - offsetAt(desired);
    instant = desired - offsetAt(instant);
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
    if (Number(parts.year) !== y || Number(parts.month) !== mo || Number(parts.day) !== d || Number(parts.hour) !== h || Number(parts.minute) !== mi) return null;
    return new Date(instant);
  } catch { return null; }
}
