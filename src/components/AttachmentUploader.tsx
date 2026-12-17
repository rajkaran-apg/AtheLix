'use client';

import { useEffect, useRef, useState } from 'react';
import { FileText, Film, ImageIcon, Paperclip, Trash2 } from 'lucide-react';
import {
  ATTACHMENT_ACCEPT_ATTR,
  MAX_POST_ATTACHMENTS,
  type PostAttachment,
  classifyAttachmentMime,
  formatAttachmentSize,
  sanitizeUploadFilename,
} from '@/lib/attachments';
import { createClient as createBrowserSupabase } from '@/lib/supabase/browser';
import { getSupabaseConfig } from '@/lib/supabase/config';

type LocalAttachmentItem = PostAttachment & {
  previewUrl?: string;
};

function uploadFileWithProgress(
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
    xhr.setRequestHeader('x-upsert', 'false');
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
        let message = `Upload failed (${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { message?: string; error?: string };
          if (parsed.message) message = parsed.message;
          else if (parsed.error) message = parsed.error;
        } catch {
          // keep HTTP status detail
        }
        resolve({ ok: false, error: message });
      }
    };

    xhr.onerror = () => resolve({ ok: false, error: 'Network error while uploading file.' });
    xhr.send(file);
  });
}

export function AttachmentUploader({
  scopePrefix,
  disabled = false,
  onBusyChange,
}: {
  scopePrefix: string;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<LocalAttachmentItem[]>([]);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      for (const item of items) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [items]);

  async function handleSelectFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (selected.length === 0) return;

    setError(null);

    if (items.length + selected.length > MAX_POST_ATTACHMENTS) {
      setError(`You can attach up to ${MAX_POST_ATTACHMENTS} files per post.`);
      return;
    }

    const supabase = createBrowserSupabase();
    const config = getSupabaseConfig();
    if (!supabase || !config) {
      setError('Storage is not configured.');
      return;
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      setError('Please sign in again before uploading attachments.');
      return;
    }

    onBusyChange?.(true);

    for (const file of selected) {
      const check = classifyAttachmentMime(file.type, file.size);
      if (!check.ok) {
        setError(`${file.name}: ${check.error}`);
        continue;
      }

      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const safeName = sanitizeUploadFilename(file.name);
      const objectPath = `${scopePrefix}/${id}-${safeName}`;
      const uploadUrl = `${config.url}/storage/v1/object/post-attachments/${objectPath}`;

      setUploadingName(file.name);
      setProgress(0);

      const res = await uploadFileWithProgress(
        uploadUrl,
        file,
        session.access_token,
        config.key,
        (pct) => setProgress(pct),
      );

      if (!res.ok) {
        setError(`${file.name}: ${res.error || 'Upload failed.'}`);
        continue;
      }

      const previewUrl =
        check.kind === 'image' || check.kind === 'video'
          ? URL.createObjectURL(file)
          : undefined;

      const uploadedItem: LocalAttachmentItem = {
        id,
        kind: check.kind,
        path: objectPath,
        name: file.name.slice(0, 160),
        mimeType: file.type,
        size: file.size,
        previewUrl,
      };

      setItems((prev) => [...prev, uploadedItem]);
    }

    setUploadingName(null);
    setProgress(null);
    onBusyChange?.(false);
  }

  async function handleRemove(id: string) {
    const target = items.find((item) => item.id === id);
    if (!target) return;

    setItems((prev) => prev.filter((item) => item.id !== id));
    if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);

    const supabase = createBrowserSupabase();
    if (supabase) {
      await supabase.storage.from('post-attachments').remove([target.path]);
    }
  }

  const serialized: PostAttachment[] = items.map((item) => ({
    id: item.id,
    kind: item.kind,
    path: item.path,
    name: item.name,
    mimeType: item.mimeType,
    size: item.size,
  }));

  const isBusy = uploadingName !== null;

  return (
    <div className="stack-sm">
      <input type="hidden" name="attachmentsJson" value={JSON.stringify(serialized)} />

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-sm)' }}>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT_ATTR}
            onChange={handleSelectFiles}
            style={{ display: 'none' }}
            aria-label="Attach image, video, or file"
          />
          <button
            type="button"
            disabled={disabled || isBusy || items.length >= MAX_POST_ATTACHMENTS}
            onClick={() => inputRef.current?.click()}
            className="btn btn-secondary btn-sm"
          >
            <Paperclip size={15} aria-hidden="true" />
            <span>
              {isBusy
                ? `Uploading ${progress ?? 0}%…`
                : `Add photo, video, or file (${items.length}/${MAX_POST_ATTACHMENTS})`}
            </span>
          </button>
        </div>

        <span className="t-label-sm text-muted">
          Images (10 MB) · Videos (50 MB) · Files (20 MB)
        </span>
      </div>

      {isBusy && (
        <div className="inset-box inset-pad stack-sm" role="status" aria-live="polite">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
            <span className="t-label-sm">Uploading {uploadingName}</span>
            <span className="t-label-sm tabular-nums">{progress ?? 0}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress ?? 0}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="banner banner-error">
          <span className="t-label-sm">{error}</span>
        </div>
      )}

      {items.length > 0 && (
        <div className="attachment-preview-grid">
          {items.map((item) => (
            <div key={item.id} className="inset-box attachment-preview-card">
              {item.kind === 'image' && item.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.previewUrl}
                  alt={item.name}
                  className="attachment-preview-media"
                />
              ) : item.kind === 'video' && item.previewUrl ? (
                <video
                  src={item.previewUrl}
                  controls
                  muted
                  playsInline
                  preload="metadata"
                  className="attachment-preview-media"
                />
              ) : (
                <div className="attachment-file-badge">
                  <FileText size={20} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                </div>
              )}

              <div className="attachment-preview-meta">
                <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="t-label-sm truncate-line">{item.name}</span>
                  <span className="t-label-sm text-muted tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {item.kind === 'image' ? (
                      <ImageIcon size={12} aria-hidden="true" />
                    ) : item.kind === 'video' ? (
                      <Film size={12} aria-hidden="true" />
                    ) : (
                      <FileText size={12} aria-hidden="true" />
                    )}
                    <span>{formatAttachmentSize(item.size)}</span>
                  </span>
                </div>

                <button
                  type="button"
                  disabled={disabled || isBusy}
                  onClick={() => handleRemove(item.id)}
                  aria-label={`Remove ${item.name}`}
                  className="btn btn-danger btn-sm"
                  style={{ minHeight: 34, padding: '4px 10px' }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
