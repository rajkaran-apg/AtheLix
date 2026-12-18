import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Bell,
  Compass,
  Home,
  PlusSquare,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SquarePen,
  Users,
} from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { MemberAvatar } from '@/components/MemberAvatar';
import { NavPendingHint } from '@/components/NavPendingHint';
import type { ShellContext } from '@/lib/app-shell';

export type NavSection =
  | 'home'
  | 'discover'
  | 'network'
  | 'notifications'
  | 'workspace'
  | 'settings'
  | 'moderation';

export function AppShell({
  shell,
  active,
  mobileTitle,
  rightRail,
  children,
}: {
  shell: ShellContext;
  active: NavSection;
  mobileTitle: string;
  rightRail?: ReactNode;
  children: ReactNode;
}) {
  const primaryManagedOrg = shell.managedOrgs[0];
  const workspaceHref = primaryManagedOrg
    ? `/organizations/${primaryManagedOrg.id}/manage`
    : '/organizations/request';
  const workspaceLabel = primaryManagedOrg ? 'Org Workspace' : 'Request listing';
  const WorkspaceIcon = primaryManagedOrg ? SquarePen : PlusSquare;

  const displayName = shell.profile.display_name || 'AtheLix Member';
  const subline = [shell.profile.role, shell.profile.discipline].filter(Boolean).join(' · ') || 'Community member';

  return (
    <div className="app-shell">
      {/* Mobile Compact Header */}
      <header className="mobile-topbar">
        <BrandMark compact href="/home" />
        <div className="mobile-topbar-right">
          {primaryManagedOrg && (
            <Link
              href={workspaceHref}
              className={`pill ${active === 'workspace' ? 'pill-primary-soft' : ''}`}
            >
              <span>Workspace</span>
            </Link>
          )}
          {shell.isAdmin && (
            <>
              <Link
                href="/admin/organizations"
                className={`pill ${active === 'moderation' ? 'pill-highlight' : 'pill-secondary'}`}
              >
                <ShieldCheck size={14} aria-hidden="true" />
                <span>Moderation</span>
              </Link>
              <Link href="/admin" className="pill pill-error">
                <ShieldAlert size={14} aria-hidden="true" />
                <span>Admin</span>
              </Link>
            </>
          )}
          <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
            {mobileTitle}
          </span>
        </div>
      </header>

      {/* Main Responsive Grid */}
      <div className="shell-grid">
        {/* Left Navigation Rail (Desktop) */}
        <aside className="left-rail" aria-label="Primary sidebar">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xl)' }}>
            <div className="rail-brand-row">
              <BrandMark href="/home" />
            </div>

            <nav aria-label="Primary navigation" className="rail-nav">
              <Link
                href="/home"
                prefetch={true}
                aria-current={active === 'home' ? 'page' : undefined}
                className={`rail-nav-link ${active === 'home' ? 'is-active' : ''}`}
              >
                <span className="rail-nav-link-inner">
                  <Home size={20} aria-hidden="true" />
                  <span>Home</span>
                </span>
                <NavPendingHint />
              </Link>

              <Link
                href="/organizations"
                prefetch={true}
                aria-current={active === 'discover' ? 'page' : undefined}
                className={`rail-nav-link ${active === 'discover' ? 'is-active' : ''}`}
              >
                <span className="rail-nav-link-inner">
                  <Compass size={20} aria-hidden="true" />
                  <span>Explore</span>
                </span>
                <NavPendingHint />
              </Link>

              <Link
                href="/network"
                prefetch={true}
                aria-current={active === 'network' ? 'page' : undefined}
                className={`rail-nav-link ${active === 'network' ? 'is-active' : ''}`}
              >
                <span className="rail-nav-link-inner">
                  <Users size={20} aria-hidden="true" />
                  <span>Network</span>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <NavPendingHint />
                  {shell.pendingConnectionsCount > 0 && (
                    <span className="pill pill-highlight tabular-nums">
                      {shell.pendingConnectionsCount}
                    </span>
                  )}
                </span>
              </Link>

              <Link
                href="/notifications"
                prefetch={true}
                aria-current={active === 'notifications' ? 'page' : undefined}
                className={`rail-nav-link ${active === 'notifications' ? 'is-active' : ''}`}
              >
                <span className="rail-nav-link-inner">
                  <Bell size={20} aria-hidden="true" />
                  <span>Notifications</span>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <NavPendingHint />
                  {shell.unreadCount > 0 && (
                    <span className="pill pill-highlight tabular-nums">
                      {shell.unreadCount} unread
                    </span>
                  )}
                </span>
              </Link>

              <Link
                href={workspaceHref}
                prefetch={true}
                aria-current={active === 'workspace' ? 'page' : undefined}
                className={`rail-nav-link ${active === 'workspace' ? 'is-active' : ''}`}
              >
                <span className="rail-nav-link-inner">
                  <WorkspaceIcon size={20} aria-hidden="true" />
                  <span>{workspaceLabel}</span>
                </span>
                <NavPendingHint />
              </Link>

              <Link
                href="/settings"
                prefetch={true}
                aria-current={active === 'settings' ? 'page' : undefined}
                className={`rail-nav-link ${active === 'settings' ? 'is-active' : ''}`}
              >
                <span className="rail-nav-link-inner">
                  <Settings size={20} aria-hidden="true" />
                  <span>Settings</span>
                </span>
                <NavPendingHint />
              </Link>

              {shell.isAdmin && (
                <>
                  <Link
                    href="/admin/organizations"
                    prefetch={true}
                    aria-current={active === 'moderation' ? 'page' : undefined}
                    className={`rail-nav-link ${active === 'moderation' ? 'is-active' : ''}`}
                  >
                    <span className="rail-nav-link-inner">
                      <ShieldCheck size={20} aria-hidden="true" />
                      <span>Moderation</span>
                    </span>
                    <NavPendingHint />
                  </Link>

                  <div className="nav-admin-divider">
                    <Link href="/admin" prefetch={true} className="rail-admin-link">
                      <span className="rail-nav-link-inner">
                        <ShieldAlert size={20} aria-hidden="true" />
                        <span>Admin Control</span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <NavPendingHint />
                        <span className="t-label-sm">Ops</span>
                      </span>
                    </Link>
                  </div>
                </>
              )}
            </nav>
          </div>

          <Link href="/settings#profile" prefetch={true} className="surface-card rail-member-card" aria-label={`Signed in as ${displayName}`}>
            <MemberAvatar avatarPath={shell.profile.avatar_path} name={displayName} size={40} />
            <div className="rail-member-meta">
              <span className="t-label-lg truncate-line">{displayName}</span>
              <span className="t-label-sm truncate-line" style={{ color: 'var(--on-surface-variant)' }}>
                {subline}
              </span>
            </div>
          </Link>
        </aside>

        {/* Main Content Column */}
        <main className={`shell-main page-enter-effect ${rightRail ? 'shell-main-center' : 'shell-main-wide'}`}>
          {shell.controls.maintenance_mode && (
            <FeedbackBanner
              variant="error"
              title="Maintenance read-only mode active"
              message={
                shell.controls.maintenance_message ||
                'Platform administrators have temporarily enabled read-only maintenance mode. Browsing remains available while writes are paused.'
              }
            />
          )}

          {shell.profile.is_suspended && active !== 'settings' ? (
            <section className="surface-card empty-state-card" role="alert">
              <div className="icon-circle" style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}>
                <AlertTriangle size={24} aria-hidden="true" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                <h1 className="t-headline-lg">Account suspended</h1>
                <p className="t-body-md" style={{ color: 'var(--on-surface-variant)', maxWidth: '58ch' }}>
                  Your AtheLix account is currently suspended from community activity.
                  {shell.profile.suspended_reason ? ` Reason: ${shell.profile.suspended_reason}` : ''}
                </p>
              </div>
              <Link href="/settings" className="btn btn-secondary">
                Open account settings
              </Link>
            </section>
          ) : (
            children
          )}
        </main>

        {/* Optional Right Rail */}
        {rightRail ? <aside className="right-rail">{rightRail}</aside> : null}
      </div>

      {/* Mobile Bottom Navigation */}
      <nav aria-label="Mobile navigation" className="mobile-bottom-nav">
        <Link
          href="/home"
          prefetch={true}
          aria-current={active === 'home' ? 'page' : undefined}
          className={`mobile-nav-item ${active === 'home' ? 'is-active' : ''}`}
        >
          <Home size={20} aria-hidden="true" />
          <NavPendingHint />
          <span>Home</span>
        </Link>

        <Link
          href="/organizations"
          prefetch={true}
          aria-current={active === 'discover' ? 'page' : undefined}
          className={`mobile-nav-item ${active === 'discover' ? 'is-active' : ''}`}
        >
          <Compass size={20} aria-hidden="true" />
          <NavPendingHint />
          <span>Explore</span>
        </Link>

        <Link
          href="/network"
          prefetch={true}
          aria-current={active === 'network' ? 'page' : undefined}
          className={`mobile-nav-item ${active === 'network' ? 'is-active' : ''}`}
        >
          <Users size={20} aria-hidden="true" />
          <NavPendingHint />
          {shell.pendingConnectionsCount > 0 && (
            <span className="mobile-nav-dot" aria-label={`${shell.pendingConnectionsCount} pending requests`} />
          )}
          <span>Network</span>
        </Link>

        <Link
          href="/notifications"
          prefetch={true}
          aria-current={active === 'notifications' ? 'page' : undefined}
          className={`mobile-nav-item ${active === 'notifications' ? 'is-active' : ''}`}
        >
          <Bell size={20} aria-hidden="true" />
          <NavPendingHint />
          {shell.unreadCount > 0 && <span className="mobile-nav-dot" aria-label={`${shell.unreadCount} unread notifications`} />}
          <span>Alerts</span>
        </Link>

        <Link
          href="/settings"
          prefetch={true}
          aria-current={active === 'settings' ? 'page' : undefined}
          className={`mobile-nav-item ${active === 'settings' ? 'is-active' : ''}`}
        >
          <Settings size={20} aria-hidden="true" />
          <NavPendingHint />
          <span>Settings</span>
        </Link>
      </nav>
    </div>
  );
}
