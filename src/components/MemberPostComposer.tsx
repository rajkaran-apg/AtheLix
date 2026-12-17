'use client';

import { useState } from 'react';
import { Send } from 'lucide-react';
import { AttachmentUploader } from '@/components/AttachmentUploader';
import { SubmitButton } from '@/components/SubmitButton';
import { createMemberPost } from '@/app/network/actions';

export function MemberPostComposer({
  userId,
  returnTo,
  placeholder,
  submitLabel = 'Post update',
  audienceVariant = 'compact',
}: {
  userId: string;
  returnTo: '/home' | '/network';
  placeholder: string;
  submitLabel?: string;
  audienceVariant?: 'compact' | 'detailed';
}) {
  const [uploading, setUploading] = useState(false);

  return (
    <form action={createMemberPost} className="form-stack">
      <input type="hidden" name="returnTo" value={returnTo} />
      <label className="field-group">
        <span className="field-label t-label-sm">Update text</span>
        <textarea
          name="body"
          rows={3}
          maxLength={2000}
          required
          placeholder={placeholder}
          className="textarea-control"
        />
      </label>

      <AttachmentUploader scopePrefix={`member/${userId}`} onBusyChange={setUploading} />

      <div className="submit-row">
        <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
          <span className="t-label-sm">Audience:</span>
          <select name="audience" defaultValue="connections" className="select-control" style={{ width: 'auto', minWidth: 185 }}>
            <option value="connections">
              {audienceVariant === 'detailed' ? 'Accepted connections only' : 'Connections only'}
            </option>
            <option value="public">All signed-in members</option>
            <option value="private">Only me (private)</option>
          </select>
        </label>

        <SubmitButton pendingLabel="Sharing…" disabled={uploading} className="btn btn-primary btn-sm">
          <Send size={15} aria-hidden="true" />
          <span>{uploading ? 'Wait for upload…' : submitLabel}</span>
        </SubmitButton>
      </div>
    </form>
  );
}
