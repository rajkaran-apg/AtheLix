'use client';

import { useState } from 'react';
import { CalendarDays, CheckCircle2, Inbox, MapPin } from 'lucide-react';
import { PostAttachmentsGallery } from '@/components/PostAttachmentsGallery';
import type { ResolvedPostAttachment } from '@/lib/attachments';

export type ProfilePost = {
  id: string;
  body: string;
  attachments?: ResolvedPostAttachment[];
  created_at: string;
};

export type ProfileEvent = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  time_zone: string;
  location: string | null;
  status: string;
};

export type ProfileRosterItem = {
  id: string;
  playerName: string;
  roleLabel: string;
  message: string | null;
  createdAt: string;
};

export function OrganizationProfileTabs({
  posts,
  events,
  roster,
}: {
  posts: ProfilePost[];
  events: ProfileEvent[];
  roster: ProfileRosterItem[];
}) {
  const [tab, setTab] = useState<'posts' | 'events' | 'roster'>('posts');

  return (
    <>
      <div className="org-tabs-bar">
        <div className="tab-row" role="tablist" aria-label="Organization sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'posts'}
            onClick={() => setTab('posts')}
            className={`tab-pill ${tab === 'posts' ? 'is-active' : ''}`}
          >
            Posts ({posts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'events'}
            onClick={() => setTab('events')}
            className={`tab-pill ${tab === 'events' ? 'is-active' : ''}`}
          >
            Upcoming events ({events.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'roster'}
            onClick={() => setTab('roster')}
            className={`tab-pill ${tab === 'roster' ? 'is-active' : ''}`}
          >
            Consented roster ({roster.length})
          </button>
        </div>
      </div>

      {tab === 'posts' && (
        <section aria-label="Organization posts" className="feed-list">
          {posts.length > 0 ? (
            posts.map((post) => (
              <article key={post.id} className="surface-card feed-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
                  <span className="t-label-sm tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                    {formatDate(post.created_at, true)}
                  </span>
                  <span className="pill">Published post</span>
                </div>
                <p className="t-body-lg feed-card-body">{post.body}</p>
                {post.attachments && post.attachments.length > 0 && (
                  <PostAttachmentsGallery attachments={post.attachments} />
                )}
              </article>
            ))
          ) : (
            <EmptySection message="This organization has not published any posts yet. Follow to receive updates when they publish." />
          )}
        </section>
      )}

      {tab === 'events' && (
        <section aria-label="Upcoming events" className="feed-list">
          {events.length > 0 ? (
            events.map((event) => (
              <article key={event.id} className="surface-card feed-card">
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
                  <h2 className="t-headline-editorial">{event.title}</h2>
                  <span
                    className={
                      event.status === 'rescheduled' || event.status === 'cancelled'
                        ? 'pill pill-error'
                        : 'pill pill-primary-soft'
                    }
                  >
                    {event.status === 'rescheduled'
                      ? 'Rescheduled'
                      : event.status === 'cancelled'
                        ? 'Cancelled'
                        : 'Scheduled'}
                  </span>
                </div>
                {event.description && (
                  <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                    {event.description}
                  </p>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)', color: 'var(--on-surface-variant)' }}>
                  <span className="event-meta-row t-body-md tabular-nums">
                    <CalendarDays size={16} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                    {formatDate(event.starts_at, true, event.time_zone)} – {formatTimeOnly(event.ends_at, event.time_zone)} ({event.time_zone})
                  </span>
                  {event.location && (
                    <span className="event-meta-row t-body-md">
                      <MapPin size={16} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                      {event.location}
                    </span>
                  )}
                </div>
              </article>
            ))
          ) : (
            <EmptySection message="No upcoming events are scheduled right now." />
          )}
        </section>
      )}

      {tab === 'roster' && (
        <section aria-label="Consented roster announcements" className="feed-list">
          {roster.length > 0 ? (
            roster.map((entry) => (
              <article
                key={entry.id}
                className="surface-card feed-card"
                style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="t-title-md">{entry.playerName}</span>
                  <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                    {entry.roleLabel} · Announced {formatDate(entry.createdAt)} · Active member consent
                  </span>
                  {entry.message && <p className="t-body-md">{entry.message}</p>}
                </div>

                <span className="pill pill-secondary">
                  <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <span>Consented</span>
                </span>
              </article>
            ))
          ) : (
            <EmptySection message="No consented roster announcements have been published for this organization yet." />
          )}
        </section>
      )}
    </>
  );
}

function EmptySection({ message }: { message: string }) {
  return (
    <div className="surface-card empty-state-card">
      <Inbox size={28} style={{ color: 'var(--on-surface-variant)' }} aria-hidden="true" />
      <h2 className="t-headline-editorial">No published updates yet</h2>
      <p className="t-body-md" style={{ color: 'var(--on-surface-variant)', maxWidth: '56ch' }}>
        {message}
      </p>
    </div>
  );
}

function formatDate(value: string, withTime = false, timeZone?: string) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' as const } : {}),
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}

function formatTimeOnly(value: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}
