import type { Metadata } from 'next';
import Link from 'next/link';
import { parseCursor, sliceCursorPage } from '@algorithms/cursor-pagination';
import {
  ArrowRight,
  CalendarDays,
  CalendarX2,
  CheckCircle2,
  Compass,
  Info,
  MailOpen,
  MessageSquareDot,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { SubmitButton } from '@/components/SubmitButton';
import { getShellContext } from '@/lib/app-shell';
import { createClient } from '@/lib/supabase/server';
import { markAllNotificationsRead, markNotificationRead } from './actions';

export const metadata: Metadata = {
  title: 'Notifications',
};

export const dynamic = 'force-dynamic';

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  kind: 'event' | 'organization' | 'system';
  created_at: string;
  read_at: string | null;
  organization_id: string | null;
  event_id: string | null;
};

const NOTIFICATIONS_PAGE_SIZE = 25;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; cursor?: string }>;
}) {
  const [params, preClient] = await Promise.all([searchParams, createClient()]);
  const cursor = parseCursor(params.cursor || null);

  let notifQuery = preClient
    ? preClient
        .from('notifications')
        .select('id,title,body,kind,created_at,read_at,organization_id,event_id')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(NOTIFICATIONS_PAGE_SIZE + 1)
    : null;

  if (notifQuery && cursor) {
    notifQuery = notifQuery.or(
      `created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`,
    );
  }

  const [{ shell }, notifRes] = await Promise.all([
    getShellContext({ requireOnboarded: true }),
    notifQuery ?? Promise.resolve({ data: [] }),
  ]);

  const rawNotifications = (notifRes.data || []) as NotificationRow[];
  const { page: notifications, nextCursor } = sliceCursorPage(
    rawNotifications,
    NOTIFICATIONS_PAGE_SIZE,
    (n) => ({ at: n.created_at, id: n.id }),
  );
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <AppShell shell={shell} active="notifications" mobileTitle="Notifications">
      <header className="page-head">
        <div className="page-head-row">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
            <h1 className="t-display">Notifications</h1>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Event updates, schedule changes, and organization listing decisions.
            </p>
          </div>
          {(notifications.length > 0 || shell.unreadCount > 0) && (
            <form action={markAllNotificationsRead}>
              <button
                type="submit"
                disabled={unreadCount === 0 && shell.unreadCount === 0}
                className="btn btn-secondary btn-sm"
              >
                Mark all as read
              </button>
            </form>
          )}
        </div>
      </header>

      {shell.controls.notifications_paused && (
        <FeedbackBanner
          variant="info"
          title="Notification delivery paused"
          message="Platform administrators have temporarily paused new in-app notification delivery."
        />
      )}
      {params.error && <FeedbackBanner variant="error" title="Update failed" message={params.error} />}

      {notifications.length === 0 ? (
        <section className="surface-card empty-state-card">
          <div className="icon-circle">
            <CheckCircle2 size={24} aria-hidden="true" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            <h2 className="t-headline-md">You are all caught up</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)', maxWidth: '56ch' }}>
              Event announcements, schedule updates, and listing review decisions from organizations you follow or request will appear here.
            </p>
          </div>
          <Link href="/organizations" className="btn btn-secondary">
            <Compass size={16} aria-hidden="true" />
            <span>Discover organizations</span>
          </Link>
        </section>
      ) : (
        <section aria-label="Notification items" className="feed-list" style={{ maxWidth: 768 }}>
          {notifications.map((n) => {
            const isUnread = !n.read_at;
            const kindMeta = getKindMeta(n);

            return (
              <article
                key={n.id}
                className={`surface-card notification-card ${isUnread ? 'is-unread' : ''}`}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-sm)' }}>
                    {isUnread ? (
                      <span role="status" className="pill pill-highlight">
                        <MessageSquareDot size={14} aria-hidden="true" />
                        <span>Unread</span>
                      </span>
                    ) : (
                      <span className="pill">
                        <MailOpen size={14} aria-hidden="true" />
                        <span>Read</span>
                      </span>
                    )}

                    <span role="status" className={kindMeta.pillClass}>
                      {kindMeta.icon}
                      <span>{kindMeta.label}</span>
                    </span>
                  </div>

                  <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                    {new Intl.DateTimeFormat('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(n.created_at))}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
                  <h2 className="t-title-md">{n.title}</h2>
                  <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                    {n.body}
                  </p>
                </div>

                {(n.organization_id || isUnread) && (
                  <div className="feed-card-footer" style={{ paddingTop: 'var(--space-sm)' }}>
                    {n.organization_id ? (
                      <Link
                        href={
                          n.title.toLowerCase().includes('approved')
                            ? `/organizations/${n.organization_id}/manage`
                            : `/organizations/${n.organization_id}`
                        }
                        className="text-action-link"
                      >
                        <span>
                          {n.title.toLowerCase().includes('approved')
                            ? 'Open organization workspace'
                            : n.kind === 'event'
                              ? 'Open event details'
                              : 'View organization'}
                        </span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    ) : (
                      <span />
                    )}

                    {isUnread && (
                      <form action={markNotificationRead}>
                        <input type="hidden" name="notificationId" value={n.id} />
                        <SubmitButton pendingLabel="Marking…" className="text-action-link t-label-sm" >
                          Mark as read
                        </SubmitButton>
                      </form>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {(cursor || nextCursor) && (
            <nav
              aria-label="Notification pagination"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-md)',
                paddingTop: 'var(--space-xs)',
              }}
            >
              {cursor ? (
                <Link href="/notifications" className="btn btn-secondary btn-sm">
                  Newest notifications
                </Link>
              ) : (
                <span />
              )}
              {nextCursor && (
                <Link
                  href={`/notifications?cursor=${encodeURIComponent(nextCursor)}`}
                  className="btn btn-secondary btn-sm"
                >
                  Older notifications
                </Link>
              )}
            </nav>
          )}
        </section>
      )}
    </AppShell>
  );
}

function getKindMeta(n: NotificationRow) {
  const lower = n.title.toLowerCase();
  if (lower.startsWith('event cancelled')) {
    return {
      label: 'Cancelled',
      pillClass: 'pill pill-error',
      icon: <CalendarX2 size={14} aria-hidden="true" />,
    };
  }
  if (lower.startsWith('event rescheduled')) {
    return {
      label: 'Rescheduled',
      pillClass: 'pill pill-error',
      icon: <CalendarX2 size={14} aria-hidden="true" />,
    };
  }
  if (n.kind === 'event') {
    return {
      label: 'New event',
      pillClass: 'pill pill-primary-soft',
      icon: <CalendarDays size={14} aria-hidden="true" />,
    };
  }
  if (lower.includes('approved')) {
    return {
      label: 'Listing approved',
      pillClass: 'pill pill-secondary',
      icon: <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />,
    };
  }
  return {
    label: n.kind === 'organization' ? 'Roster update' : 'System notice',
    pillClass: 'pill pill-secondary',
    icon: <Info size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />,
  };
}
