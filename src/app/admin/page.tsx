import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getShellContext } from '@/lib/app-shell';
import { getPlatformControls } from '@/lib/platform-controls';
import {
  AdminControlRoomClient,
  type AdminAthleteClaimRow,
  type AdminAuditLogRow,
  type AdminContentReportRow,
  type AdminMemberRow,
  type AdminOrgRequestRow,
  type AdminOrgRow,
  type AdminRosterRow,
  type AdminTab,
} from '@/components/AdminControlRoomClient';

export const metadata: Metadata = {
  title: 'Admin Control Room',
};

export const dynamic = 'force-dynamic';

const VALID_TABS: readonly AdminTab[] = ['controls', 'queues', 'directory', 'admins', 'audit'];

export default async function PlatformAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; q?: string; tab?: string }>;
}) {
  const [params, { supabase, shell }] = await Promise.all([
    searchParams,
    getShellContext({ requireOnboarded: true }),
  ]);
  if (!shell.isAdmin) {
    redirect('/home');
  }

  const rawQ = (params.q || '').trim();
  const safeQ = rawQ.replace(/[%_\\,()]/g, ' ').trim();

  const [controls, aalResult, factorsResult] = await Promise.all([
    getPlatformControls(supabase),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  const hasVerifiedFactor = Boolean(
    factorsResult.data?.totp?.some((factor) => factor.status === 'verified')
  );

  let orgsQuery = supabase
    .from('organizations')
    .select(
      'id,name,slug,sport_or_game,organization_type,claim_status,is_listed,is_suspended,suspended_reason,suspended_at'
    )
    .order('is_suspended', { ascending: false })
    .order('name', { ascending: true })
    .limit(100);

  let membersQuery = supabase
    .from('profiles')
    .select(
      'id,display_name,discipline,role,location,onboarding_completed,is_suspended,suspended_reason,suspended_at'
    )
    .order('is_suspended', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(100);

  if (safeQ) {
    orgsQuery = orgsQuery.or(
      `name.ilike.%${safeQ}%,sport_or_game.ilike.%${safeQ}%,slug.ilike.%${safeQ}%`
    );
    membersQuery = membersQuery.or(
      `display_name.ilike.%${safeQ}%,discipline.ilike.%${safeQ}%,role.ilike.%${safeQ}%,location.ilike.%${safeQ}%`
    );
  }

  const [orgsRes, membersRes, orgReqsRes, athleteClaimsRes, reportsRes, auditRes, adminRosterRes] =
    await Promise.all([
      orgsQuery,
      membersQuery,
      supabase
        .from('organization_requests')
        .select(
          'id,requester_id,request_kind,requested_name,requested_slug,sport_or_game,organization_type,description,location,requested_website_url,evidence_note,created_at'
        )
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(50),
      supabase
        .from('athlete_claim_requests')
        .select('id,athlete_listing_id,requester_id,proof_url,note,created_at')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(50),
      supabase
        .from('content_reports')
        .select('id,reporter_id,target_type,target_id,reason,status,created_at')
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('admin_audit_logs')
        .select('id,actor_id,action,target_type,target_id,reason,created_at')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('platform_admins')
        .select('user_id,role,granted_by,created_at')
        .order('created_at', { ascending: true }),
    ]);

  const queryErrors = [
    orgsRes.error,
    membersRes.error,
    orgReqsRes.error,
    athleteClaimsRes.error,
    reportsRes.error,
    auditRes.error,
  ].filter(Boolean);

  const hierarchyMissing = Boolean(adminRosterRes.error);

  const schemaError =
    queryErrors.length > 0
      ? 'One or more Platform Admin tables or columns are unavailable. Ensure supabase/migrations/202612080002_directory_networking_admin.sql and 202612080003_main_admin_hierarchy.sql have been applied.'
      : hierarchyMissing
        ? 'Main Admin hierarchy migration (202612080003_main_admin_hierarchy.sql) is not applied yet. Apply it in Supabase SQL Editor to lock Main Admin privileges and manage delegated moderators.'
        : null;

  const organizations: AdminOrgRow[] = (orgsRes.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    sport_or_game: row.sport_or_game,
    organization_type: row.organization_type,
    claim_status: row.claim_status,
    is_listed: row.is_listed,
    is_suspended: row.is_suspended,
    suspended_reason: row.suspended_reason,
    suspended_at: row.suspended_at,
  }));

  const members: AdminMemberRow[] = (membersRes.data ?? []).map((row) => ({
    id: row.id,
    display_name: row.display_name,
    discipline: row.discipline,
    role: row.role,
    location: row.location,
    onboarding_completed: row.onboarding_completed,
    is_suspended: row.is_suspended,
    suspended_reason: row.suspended_reason,
    suspended_at: row.suspended_at,
  }));

  const profileNameMap = new Map<string, string>();
  for (const member of members) {
    profileNameMap.set(
      member.id,
      member.display_name
        ? `${member.display_name}${member.role ? ` (${member.role})` : ''}`
        : 'AtheLix Member'
    );
  }

  const missingProfileIds = Array.from(
    new Set(
      [
        ...(orgReqsRes.data ?? []).map((r) => r.requester_id),
        ...(athleteClaimsRes.data ?? []).map((c) => c.requester_id),
        ...(reportsRes.data ?? []).map((r) => r.reporter_id),
        ...(auditRes.data ?? [])
          .map((l) => l.actor_id)
          .filter((id): id is string => Boolean(id)),
        ...(adminRosterRes.data ?? []).map((a) => a.user_id),
        ...(adminRosterRes.data ?? [])
          .map((a) => a.granted_by)
          .filter((id): id is string => Boolean(id)),
      ].filter((id) => !profileNameMap.has(id))
    )
  );

  if (missingProfileIds.length > 0) {
    const { data: extraProfiles } = await supabase
      .from('profiles')
      .select('id,display_name,role')
      .in('id', missingProfileIds);
    for (const p of extraProfiles ?? []) {
      profileNameMap.set(
        p.id,
        p.display_name
          ? `${p.display_name}${p.role ? ` (${p.role})` : ''}`
          : 'AtheLix Member'
      );
    }
  }

  const athleteIds = Array.from(
    new Set((athleteClaimsRes.data ?? []).map((claim) => claim.athlete_listing_id))
  );
  const athleteMap = new Map<
    string,
    { display_name: string; sport_or_game: string; source_url: string | null }
  >();
  if (athleteIds.length > 0) {
    const { data: athletes } = await supabase
      .from('public_athlete_listings')
      .select('id,display_name,sport_or_game,source_url')
      .in('id', athleteIds);
    for (const athlete of athletes ?? []) {
      athleteMap.set(athlete.id, {
        display_name: athlete.display_name,
        sport_or_game: athlete.sport_or_game,
        source_url: athlete.source_url,
      });
    }
  }

  const orgRequests: AdminOrgRequestRow[] = (orgReqsRes.data ?? []).map((req) => ({
    id: req.id,
    requester_id: req.requester_id,
    requester_name: profileNameMap.get(req.requester_id) ?? null,
    request_kind: req.request_kind,
    requested_name: req.requested_name,
    requested_slug: req.requested_slug,
    sport_or_game: req.sport_or_game,
    organization_type: req.organization_type,
    description: req.description,
    location: req.location,
    requested_website_url: req.requested_website_url,
    evidence_note: req.evidence_note,
    created_at: req.created_at,
  }));

  const athleteClaims: AdminAthleteClaimRow[] = (athleteClaimsRes.data ?? []).map((claim) => {
    const listing = athleteMap.get(claim.athlete_listing_id);
    return {
      id: claim.id,
      athlete_listing_id: claim.athlete_listing_id,
      athlete_name: listing?.display_name ?? 'Athlete listing',
      athlete_sport: listing?.sport_or_game ?? 'Sports / Esports',
      source_url: listing?.source_url ?? null,
      requester_id: claim.requester_id,
      requester_name: profileNameMap.get(claim.requester_id) ?? null,
      proof_url: claim.proof_url,
      note: claim.note,
      created_at: claim.created_at,
    };
  });

  const openReports: AdminContentReportRow[] = (reportsRes.data ?? []).map((report) => ({
    id: report.id,
    reporter_id: report.reporter_id,
    reporter_name: profileNameMap.get(report.reporter_id) ?? null,
    target_type: report.target_type,
    target_id: report.target_id,
    reason: report.reason,
    status: report.status,
    created_at: report.created_at,
  }));

  const auditLogs: AdminAuditLogRow[] = (auditRes.data ?? []).map((log) => ({
    id: log.id,
    actor_id: log.actor_id,
    actor_name: log.actor_id ? (profileNameMap.get(log.actor_id) ?? null) : null,
    action: log.action,
    target_type: log.target_type,
    target_id: log.target_id,
    reason: log.reason,
    created_at: log.created_at,
  }));

  const adminRoster: AdminRosterRow[] = (adminRosterRes.data ?? []).map((row) => {
    const memberInfo = members.find((m) => m.id === row.user_id);
    return {
      user_id: row.user_id,
      role: row.role === 'main_admin' ? 'main_admin' : 'moderator',
      display_name: memberInfo?.display_name ?? profileNameMap.get(row.user_id) ?? 'Administrator',
      discipline: memberInfo?.discipline ?? null,
      member_role: memberInfo?.role ?? null,
      granted_by_name: row.granted_by ? (profileNameMap.get(row.granted_by) ?? null) : null,
      created_at: row.created_at,
    };
  });

  const initialTab = VALID_TABS.includes(params.tab as AdminTab)
    ? (params.tab as AdminTab)
    : undefined;

  return (
    <AdminControlRoomClient
      currentUserId={shell.user.id}
      isMainAdmin={shell.isMainAdmin}
      hierarchyMissing={hierarchyMissing}
      controls={controls}
      schemaError={schemaError}
      savedNotice={params.saved ?? null}
      errorMessage={params.error ?? null}
      mfaState={{
        currentLevel: aalResult.data?.currentLevel ?? 'aal1',
        hasVerifiedFactor,
        enforced: process.env.ADMIN_REQUIRE_MFA === 'true',
      }}
      adminRoster={adminRoster}
      organizations={organizations}
      members={members}
      orgRequests={orgRequests}
      athleteClaims={athleteClaims}
      openReports={openReports}
      auditLogs={auditLogs}
      initialQuery={params.q ?? ''}
      initialTab={initialTab}
    />
  );
}
