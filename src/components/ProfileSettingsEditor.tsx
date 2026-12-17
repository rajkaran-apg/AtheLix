'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, CheckCircle2, Save, Trash2 } from 'lucide-react';
import { MemberAvatar } from '@/components/MemberAvatar';
import {
  PROFILE_DISCIPLINES,
  PROFILE_ROLES,
  calculateProfileCompletion,
} from '@/lib/profile';
import { createClient as createBrowserSupabase } from '@/lib/supabase/browser';
import { getSupabaseConfig } from '@/lib/supabase/config';
import { updateProfileAvatar, updateProfileDetails } from '@/app/settings/actions';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function uploadWithProgress(
  url: string,
  file: File,
  accessToken: string,
  anonKey: string,
  onProgress: (percent: number) => void,
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', anonKey);
    xhr.setRequestHeader('x-upsert', 'true');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ ok: true });
      } else {
        let detail = `Upload failed (${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { message?: string; error?: string };
          if (parsed.message) detail = parsed.message;
          else if (parsed.error) detail = parsed.error;
        } catch {
          // keep fallback detail
        }
        resolve({ ok: false, error: detail });
      }
    };

    xhr.onerror = () => resolve({ ok: false, error: 'Network error while uploading image.' });
    xhr.send(file);
  });
}

export function ProfileSettingsEditor({
  userId,
  initialProfile,
}: {
  userId: string;
  initialProfile: {
    display_name: string | null;
    discipline: string | null;
    role: string | null;
    location: string | null;
    bio: string | null;
    avatar_path: string | null;
  };
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState(initialProfile.display_name || '');
  const [discipline, setDiscipline] = useState(initialProfile.discipline || '');
  const [role, setRole] = useState(initialProfile.role || '');
  const [location, setLocation] = useState(initialProfile.location || '');
  const [bio, setBio] = useState(initialProfile.bio || '');

  const [savedSnapshot, setSavedSnapshot] = useState(initialProfile);
  const [avatarProgress, setAvatarProgress] = useState<number | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const completion = calculateProfileCompletion(savedSnapshot);

  async function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);

    if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
      setErrorMessage('Choose a JPG, PNG, WebP, or GIF image for your profile picture.');
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setErrorMessage('Profile picture must be 5 MB or smaller.');
      return;
    }

    const supabase = createBrowserSupabase();
    const config = getSupabaseConfig();
    if (!supabase || !config) {
      setErrorMessage('Storage client is not configured.');
      return;
    }

    setAvatarBusy(true);
    setAvatarProgress(0);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      setAvatarBusy(false);
      setAvatarProgress(null);
      setErrorMessage('Please sign in again to upload a profile picture.');
      return;
    }

    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const objectPath = `${userId}/avatar-${Date.now()}.${ext}`;
    const uploadUrl = `${config.url}/storage/v1/object/avatars/${objectPath}`;

    const uploadResult = await uploadWithProgress(
      uploadUrl,
      file,
      session.access_token,
      config.key,
      (pct) => setAvatarProgress(pct),
    );

    if (!uploadResult.ok) {
      setAvatarBusy(false);
      setAvatarProgress(null);
      setErrorMessage(uploadResult.error || 'Could not upload your profile picture.');
      return;
    }

    const saveRes = await updateProfileAvatar(objectPath);
    setAvatarBusy(false);
    setAvatarProgress(null);

    if (!saveRes.ok) {
      await supabase.storage.from('avatars').remove([objectPath]);
      setErrorMessage(saveRes.error || 'Could not link uploaded profile picture.');
      return;
    }

    setSavedSnapshot((prev) => ({ ...prev, avatar_path: saveRes.avatarPath }));
    setStatusMessage('Profile picture updated.');
    router.refresh();
  }

  async function handleRemoveAvatar() {
    if (!savedSnapshot.avatar_path) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setAvatarBusy(true);

    const res = await updateProfileAvatar(null);
    setAvatarBusy(false);

    if (!res.ok) {
      setErrorMessage(res.error || 'Could not remove profile picture.');
      return;
    }

    setSavedSnapshot((prev) => ({ ...prev, avatar_path: null }));
    setStatusMessage('Profile picture removed.');
    router.refresh();
  }

  function handleSaveDetails(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const cleanName = displayName.trim();
    const cleanDiscipline = discipline.trim();
    const cleanRole = role.trim();
    const cleanLocation = location.trim();
    const cleanBio = bio.trim();

    if (cleanName.length < 2 || cleanName.length > 60) {
      setErrorMessage('Display name must be between 2 and 60 characters.');
      return;
    }
    if (!cleanDiscipline || !cleanRole) {
      setErrorMessage('Primary sport/game and community role are required.');
      return;
    }

    startSaving(async () => {
      const res = await updateProfileDetails({
        displayName: cleanName,
        discipline: cleanDiscipline,
        role: cleanRole,
        location: cleanLocation,
        bio: cleanBio,
      });

      if (!res.ok) {
        setErrorMessage(res.error || 'Could not update your profile details.');
        return;
      }

      setSavedSnapshot((prev) => ({
        ...prev,
        display_name: cleanName,
        discipline: cleanDiscipline,
        role: cleanRole,
        location: cleanLocation || null,
        bio: cleanBio || null,
      }));
      setStatusMessage('Profile details saved.');
      router.refresh();
    });
  }

  return (
    <div className="stack-lg">
      {/* Live Profile Completion Indicator */}
      <div className="inset-box inset-pad stack-sm">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
            <span className="t-title-md tabular-nums">Profile {completion.percent}% complete</span>
            <span className={`pill ${completion.percent === 100 ? 'pill-primary-soft' : 'pill-highlight'} tabular-nums`}>
              {completion.completedCount} / {completion.totalCount} fields
            </span>
          </div>
          <span className="t-label-sm text-muted">
            {completion.missingLabels.length === 0
              ? 'All profile details completed'
              : `Missing: ${completion.missingLabels.join(', ')}`}
          </span>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={completion.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Profile ${completion.percent}% complete`}
        >
          <div className="progress-fill" style={{ width: `${completion.percent}%` }} />
        </div>
      </div>

      {/* Avatar Upload & Preview Row */}
      <div className="profile-avatar-row">
        <MemberAvatar
          avatarPath={savedSnapshot.avatar_path}
          name={savedSnapshot.display_name}
          size={72}
        />

        <div className="stack-sm" style={{ flex: '1 1 240px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-sm)' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleAvatarChange}
              style={{ display: 'none' }}
              aria-label="Choose profile picture file"
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => fileInputRef.current?.click()}
              className="btn btn-secondary btn-sm"
            >
              <Camera size={16} aria-hidden="true" />
              <span>
                {avatarBusy
                  ? `Uploading ${avatarProgress ?? 0}%…`
                  : savedSnapshot.avatar_path
                    ? 'Change profile picture'
                    : 'Upload profile picture'}
              </span>
            </button>

            {savedSnapshot.avatar_path && (
              <button
                type="button"
                disabled={avatarBusy}
                onClick={handleRemoveAvatar}
                className="btn btn-danger btn-sm"
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Remove</span>
              </button>
            )}
          </div>

          <span className="t-label-sm text-muted">
            JPG, PNG, WebP, or GIF up to 5 MB. Visible to signed-in members.
          </span>

          {avatarProgress !== null && (
            <div className="progress-track" aria-label={`Upload progress ${avatarProgress}%`}>
              <div className="progress-fill" style={{ width: `${avatarProgress}%` }} />
            </div>
          )}
        </div>
      </div>

      {errorMessage && (
        <div role="alert" className="banner banner-error">
          <span className="t-body-md">{errorMessage}</span>
        </div>
      )}
      {statusMessage && (
        <div role="status" className="banner banner-success">
          <div className="banner-inner">
            <CheckCircle2 size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
            <span className="t-body-md">{statusMessage}</span>
          </div>
        </div>
      )}

      {/* Personal Profile Details Form */}
      <form onSubmit={handleSaveDetails} className="form-stack">
        <label className="field-group">
          <span className="field-label">
            Display name <span className="field-required">*</span>
          </span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            minLength={2}
            maxLength={60}
            required
            disabled={isSaving}
            placeholder="How you appear across AtheLix"
            className="input-control"
          />
        </label>

        <div className="form-grid-2">
          <label className="field-group">
            <span className="field-label">
              Primary sport or game <span className="field-required">*</span>
            </span>
            <input
              type="text"
              list="settings-discipline-options"
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value)}
              maxLength={80}
              required
              disabled={isSaving}
              placeholder="e.g. Track & Field, Football, VALORANT"
              className="input-control"
            />
            <datalist id="settings-discipline-options">
              {PROFILE_DISCIPLINES.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </label>

          <label className="field-group">
            <span className="field-label">
              Community role <span className="field-required">*</span>
            </span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              required
              disabled={isSaving}
              className="select-control"
            >
              <option value="" disabled>
                Select your role
              </option>
              {PROFILE_ROLES.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field-group">
          <span className="field-label">
            Location <span className="field-optional">(optional)</span>
          </span>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            maxLength={100}
            disabled={isSaving}
            placeholder="City, region, or online server region"
            className="input-control"
          />
        </label>

        <label className="field-group">
          <div className="field-label-row">
            <span className="field-label">
              Short bio <span className="field-optional">(optional)</span>
            </span>
            <span className="t-label-sm text-muted tabular-nums">{bio.length} / 300</span>
          </div>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={300}
            disabled={isSaving}
            placeholder="The teams you represent, events you follow, or roles you play."
            className="textarea-control"
          />
        </label>

        <div className="submit-row">
          <span className="t-label-sm text-muted">
            Updates appear on your member card and profile
          </span>
          <button type="submit" disabled={isSaving} className="btn btn-primary btn-sm">
            <Save size={16} aria-hidden="true" />
            <span>{isSaving ? 'Saving profile…' : 'Save profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
