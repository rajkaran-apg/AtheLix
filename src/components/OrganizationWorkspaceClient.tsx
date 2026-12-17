'use client';

import { useState } from 'react';
import { CalendarDays, CheckCircle2, Send, ShieldCheck, UserRound } from 'lucide-react';
import { AttachmentUploader } from '@/components/AttachmentUploader';
import { FeedbackBanner } from '@/components/FeedbackBanner';
import { SubmitButton } from '@/components/SubmitButton';
import { announcePlayer, publishEvent, publishPost } from '@/app/organizations/[id]/manage/actions';

export type ConsentPlayerOption = {
  playerId: string;
  displayName: string;
  discipline: string;
};

export function OrganizationWorkspaceClient({
  organizationId,
  organizationName,
  consentedPlayers,
  initialTab,
  successMessage,
  errorMessage,
}: {
  organizationId: string;
  organizationName: string;
  consentedPlayers: ConsentPlayerOption[];
  initialTab: 'post' | 'event' | 'roster';
  successMessage?: string;
  errorMessage?: string;
}) {
  const [tab, setTab] = useState<'post' | 'event' | 'roster'>(initialTab);
  const [dismissedSuccess, setDismissedSuccess] = useState(false);
  const [postUploading, setPostUploading] = useState(false);

  return (
    <>
      <div className="tab-row" role="tablist" aria-label="Publish update type">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'post'}
          onClick={() => setTab('post')}
          className={`tab-pill ${tab === 'post' ? 'is-active' : ''}`}
        >
          Post update
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'event'}
          onClick={() => setTab('event')}
          className={`tab-pill ${tab === 'event' ? 'is-active' : ''}`}
        >
          Event
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'roster'}
          onClick={() => setTab('roster')}
          className={`tab-pill ${tab === 'roster' ? 'is-active' : ''}`}
        >
          New-player announcement
        </button>
      </div>

      {successMessage && !dismissedSuccess && (
        <div role="status" className="banner banner-success">
          <div className="banner-inner">
            <CheckCircle2 size={20} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span className="t-label-lg">{successMessage}</span>
              <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                Followers can now view this update in their Home feed and organization profile.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDismissedSuccess(true)}
            className="text-action-link t-label-sm"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && <FeedbackBanner variant="error" title="Could not publish update" message={errorMessage} />}

      {tab === 'post' && (
        <form action={publishPost} className="surface-card settings-section-card">
          <input type="hidden" name="organizationId" value={organizationId} />
          <h2 className="t-headline-editorial">Create organization post</h2>

          <label className="field-group">
            <span className="field-label">
              Post text <span className="field-required">*</span>
            </span>
            <textarea
              name="body"
              rows={5}
              maxLength={5000}
              required
              placeholder={`Write a clear update for members following ${organizationName}`}
              className="textarea-control"
            />
          </label>

          <AttachmentUploader
            scopePrefix={`org/${organizationId}`}
            onBusyChange={setPostUploading}
          />

          <div className="submit-row">
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
              Appears in followers&apos; Home feed
            </span>
            <SubmitButton pendingLabel="Publishing…" disabled={postUploading} className="btn btn-primary">
              <Send size={16} aria-hidden="true" />
              <span>{postUploading ? 'Wait for upload…' : 'Publish post'}</span>
            </SubmitButton>
          </div>
        </form>
      )}

      {tab === 'event' && (
        <form action={publishEvent} className="surface-card settings-section-card">
          <input type="hidden" name="organizationId" value={organizationId} />
          <h2 className="t-headline-editorial">Publish event or schedule announcement</h2>

          <label className="field-group">
            <span className="field-label">
              Event title <span className="field-required">*</span>
            </span>
            <input
              name="title"
              type="text"
              maxLength={160}
              required
              placeholder="e.g. Open Tryouts, Regional Qualifier, Practice Session"
              className="input-control"
            />
          </label>

          <label className="field-group">
            <span className="field-label">
              Details <span className="field-optional">(optional)</span>
            </span>
            <textarea
              name="description"
              rows={3}
              maxLength={5000}
              placeholder="What should attendees know?"
              className="textarea-control"
            />
          </label>

          <div className="form-grid-3">
            <label className="field-group">
              <span className="field-label">
                Start date &amp; time <span className="field-required">*</span>
              </span>
              <input name="startsAt" type="datetime-local" required className="input-control tabular-nums" />
            </label>

            <label className="field-group">
              <span className="field-label">
                End date &amp; time <span className="field-required">*</span>
              </span>
              <input name="endsAt" type="datetime-local" required className="input-control tabular-nums" />
            </label>

            <label className="field-group">
              <span className="field-label">
                Timezone <span className="field-required">*</span>
              </span>
              <select name="timeZone" required defaultValue="Asia/Kolkata" className="select-control">
                <option value="Asia/Kolkata">India (IST)</option>
                <option value="UTC">UTC</option>
                <option value="Asia/Singapore">Singapore (SGT)</option>
                <option value="Asia/Dubai">Dubai (GST)</option>
                <option value="Europe/London">London</option>
                <option value="Europe/Paris">Central Europe</option>
                <option value="America/New_York">US Eastern</option>
                <option value="America/Chicago">US Central</option>
                <option value="America/Los_Angeles">US Pacific</option>
              </select>
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">
              Venue or online link <span className="field-optional">(optional)</span>
            </span>
            <input
              name="location"
              type="text"
              maxLength={200}
              placeholder="Physical venue address or online match/stream URL"
              className="input-control"
            />
          </label>

          <div className="submit-row">
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
              Notifies followers of new or updated schedule
            </span>
            <SubmitButton pendingLabel="Publishing event…" className="btn btn-primary">
              <CalendarDays size={16} aria-hidden="true" />
              <span>Publish event</span>
            </SubmitButton>
          </div>
        </form>
      )}

      {tab === 'roster' && (
        <div className="surface-card settings-section-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
            <h2 className="t-headline-editorial">Announce a new player</h2>
            <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
              Only members who have granted active roster-announcement consent to {organizationName} appear in this list.
            </p>
          </div>

          <div className="callout-box" style={{ padding: 'var(--space-lg)', display: 'flex', alignItems: 'flex-start', gap: 'var(--space-md)' }}>
            <ShieldCheck size={22} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <p className="t-body-md">
              Consent enforcement: If a member revokes consent in Settings, they cannot be selected and any existing announcement stops appearing in public feeds.
            </p>
          </div>

          {consentedPlayers.length > 0 ? (
            <form action={announcePlayer} className="form-stack">
              <input type="hidden" name="organizationId" value={organizationId} />

              <label className="field-group">
                <span className="field-label">
                  Select consented member <span className="field-required">*</span>
                </span>
                <select name="playerId" required defaultValue="" className="select-control">
                  <option value="" disabled>
                    Choose a member with active consent
                  </option>
                  {consentedPlayers.map((player) => (
                    <option key={player.playerId} value={player.playerId}>
                      {player.displayName} · {player.discipline} · Consent active
                    </option>
                  ))}
                </select>
              </label>

              <label className="field-group">
                <span className="field-label">
                  Announcement note <span className="field-optional">(optional)</span>
                </span>
                <textarea
                  name="message"
                  rows={3}
                  maxLength={1000}
                  placeholder="Optional welcome context or roster role"
                  className="textarea-control"
                />
              </label>

              <div className="submit-row">
                <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                  Consent verified before publication
                </span>
                <SubmitButton pendingLabel="Publishing…" className="btn btn-primary">
                  <UserRound size={16} aria-hidden="true" />
                  <span>Publish roster announcement</span>
                </SubmitButton>
              </div>
            </form>
          ) : (
            <div className="inset-box" style={{ padding: 'var(--space-xl)', display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
              <span className="t-title-md">No consenting members yet</span>
              <p className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
                No members have granted roster announcement consent to this organization yet. A player can grant or revoke consent from account Settings.
              </p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
