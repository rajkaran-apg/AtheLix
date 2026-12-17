import { Download, ExternalLink, FileText } from 'lucide-react';
import { formatAttachmentSize, type ResolvedPostAttachment } from '@/lib/attachments';

export function PostAttachmentsGallery({
  attachments,
}: {
  attachments: ResolvedPostAttachment[];
}) {
  if (attachments.length === 0) return null;

  const mediaItems = attachments.filter((item) => item.kind === 'image' || item.kind === 'video');
  const fileItems = attachments.filter((item) => item.kind === 'file');

  return (
    <div className="post-attachments-stack">
      {mediaItems.length > 0 && (
        <div
          className={`post-media-grid ${mediaItems.length === 1 ? 'is-single' : ''}`}
        >
          {mediaItems.map((item) => {
            if (!item.signedUrl) {
              return (
                <div key={item.id} className="inset-box inset-pad">
                  <span className="t-label-sm text-muted">
                    Attachment unavailable ({item.name})
                  </span>
                </div>
              );
            }

            if (item.kind === 'image') {
              return (
                <a
                  key={item.id}
                  href={item.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="post-media-tile"
                  aria-label={`Open full image: ${item.name}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.signedUrl}
                    alt={item.name}
                    loading="lazy"
                    className="post-media-img"
                  />
                </a>
              );
            }

            return (
              <div key={item.id} className="post-media-tile">
                <video
                  src={item.signedUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="post-media-video"
                />
              </div>
            );
          })}
        </div>
      )}

      {fileItems.length > 0 && (
        <div className="stack-sm">
          {fileItems.map((file) => (
            <div key={file.id} className="inset-box post-file-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)', minWidth: 0 }}>
                <div className="icon-square" aria-hidden="true">
                  <FileText size={18} />
                </div>
                <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="t-label-lg truncate-line">{file.name}</span>
                  <span className="t-label-sm text-muted tabular-nums">
                    {formatAttachmentSize(file.size)}
                  </span>
                </div>
              </div>

              {file.signedUrl ? (
                <a
                  href={file.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Open file</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              ) : (
                <span className="t-label-sm text-muted">Unavailable</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
