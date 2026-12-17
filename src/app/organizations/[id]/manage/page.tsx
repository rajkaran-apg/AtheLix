import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  OrganizationWorkspaceClient,
  type ConsentPlayerOption,
} from '@/components/OrganizationWorkspaceClient';
import { getShellContext } from '@/lib/app-shell';

export const dynamic = 'force-dynamic';

export default async function ManageOrganizationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; posted?: string; event?: string; player?: string; tab?: string }>;
}) {
  const { id } = await params;
  const { supabase, shell } = await getShellContext({ requireOnboarded: true });

  const [{ data: org }, { data: membership }, { data: consentRows }, search] = await Promise.all([
    supabase.from('organizations').select('id,name,sport_or_game').eq('id', id).maybeSingle(),
    supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', id)
      .eq('member_id', shell.user.id)
      .maybeSingle(),
    supabase.from('announcement_consents').select('player_id').eq('organization_id', id).is('revoked_at', null),
    searchParams,
  ]);

  if (!org || !membership) redirect(`/organizations/${id}`);

  const { data: consentProfiles } = consentRows?.length
    ? await supabase
        .from('profiles')
        .select('id,display_name,discipline')
        .in(
          'id',
          consentRows.map((row) => row.player_id),
        )
    : { data: [] };

  const consentProfileById = new Map((consentProfiles || []).map((profile) => [profile.id, profile]));

  const consentedPlayers: ConsentPlayerOption[] = (consentRows || []).map((row) => {
    const profile = consentProfileById.get(row.player_id);
    return {
      playerId: row.player_id,
      displayName: profile?.display_name || 'AtheLix member',
      discipline: profile?.discipline || 'Member',
    };
  });

  const initialTab: 'post' | 'event' | 'roster' =
    search.tab === 'event' || search.event
      ? 'event'
      : search.tab === 'roster' || search.player
        ? 'roster'
        : 'post';

  const successMessage = search.posted
    ? 'Post published to followers'
    : search.event
      ? 'Event published and followers notified'
      : search.player
        ? 'Consented player announcement published'
        : undefined;

  return (
    <AppShell shell={shell} active="workspace" mobileTitle="Workspace">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
        <Link href={`/organizations/${id}`} className="text-action-link">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Back to {org.name}</span>
        </Link>

        {shell.managedOrgs.length > 1 && (
          <div className="tab-row" aria-label="Switch managed organization">
            {shell.managedOrgs.map((managed) => (
              <Link
                key={managed.id}
                href={`/organizations/${managed.id}/manage`}
                className={`tab-pill ${managed.id === id ? 'is-active' : ''}`}
              >
                {managed.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      <header className="page-head" style={{ maxWidth: 768 }}>
        <span className="t-label-sm" style={{ color: 'var(--primary)' }}>
          Organization staff workspace · {org.name}
        </span>
        <h1 className="t-display">Publish an update</h1>
        <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
          Share posts, schedule events, or announce new players who have granted active roster consent.
        </p>
      </header>

      <div style={{ maxWidth: 768, display: 'flex', flexDirection: 'column', gap: 'var(--space-xl)' }}>
        <OrganizationWorkspaceClient
          organizationId={id}
          organizationName={org.name}
          consentedPlayers={consentedPlayers}
          initialTab={initialTab}
          successMessage={successMessage}
          errorMessage={search.error}
        />
      </div>
    </AppShell>
  );
}
