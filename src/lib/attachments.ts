import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';

export const MAX_POST_ATTACHMENTS = 4;

export const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export const FILE_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
]);

export const ATTACHMENT_SIZE_LIMITS = {
  image: 10 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  file: 20 * 1024 * 1024,
} as const;

export const ATTACHMENT_ACCEPT_ATTR = [
  ...IMAGE_MIME_TYPES,
  ...VIDEO_MIME_TYPES,
  ...FILE_MIME_TYPES,
].join(',');

export type AttachmentKind = 'image' | 'video' | 'file';

export type PostAttachment = {
  id: string;
  kind: AttachmentKind;
  path: string;
  name: string;
  mimeType: string;
  size: number;
};

export type ResolvedPostAttachment = PostAttachment & {
  signedUrl: string | null;
};

const attachmentSchema = z.object({
  id: z.string().min(1).max(80),
  kind: z.enum(['image', 'video', 'file']),
  path: z.string().min(5).max(320),
  name: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(3).max(120),
  size: z.number().int().positive().max(ATTACHMENT_SIZE_LIMITS.video),
});

export function classifyAttachmentMime(
  mimeType: string,
  size: number,
): { ok: true; kind: AttachmentKind } | { ok: false; error: string } {
  if (IMAGE_MIME_TYPES.has(mimeType)) {
    if (size > ATTACHMENT_SIZE_LIMITS.image) {
      return { ok: false, error: 'Images must be 10 MB or smaller.' };
    }
    return { ok: true, kind: 'image' };
  }
  if (VIDEO_MIME_TYPES.has(mimeType)) {
    if (size > ATTACHMENT_SIZE_LIMITS.video) {
      return { ok: false, error: 'Videos must be 50 MB or smaller.' };
    }
    return { ok: true, kind: 'video' };
  }
  if (FILE_MIME_TYPES.has(mimeType)) {
    if (size > ATTACHMENT_SIZE_LIMITS.file) {
      return { ok: false, error: 'Documents and archives must be 20 MB or smaller.' };
    }
    return { ok: true, kind: 'file' };
  }
  return {
    ok: false,
    error: 'Unsupported file type. Allowed: JPG, PNG, WebP, GIF, MP4, WebM, MOV, PDF, TXT, CSV, DOC, DOCX, ZIP.',
  };
}

export function sanitizeUploadFilename(filename: string): string {
  const clean = filename
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
  return clean || 'attachment';
}

export function parseSubmittedAttachments(
  rawJson: FormDataEntryValue | null,
  expectedPrefix: string,
): { ok: true; attachments: PostAttachment[] } | { ok: false; error: string } {
  const text = typeof rawJson === 'string' ? rawJson.trim() : '';
  if (!text || text === '[]') {
    return { ok: true, attachments: [] };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Attachment metadata was malformed.' };
  }

  const listSchema = z.array(attachmentSchema).max(MAX_POST_ATTACHMENTS);
  const parsedList = listSchema.safeParse(parsedRaw);
  if (!parsedList.success) {
    return { ok: false, error: `You can attach up to ${MAX_POST_ATTACHMENTS} valid files per post.` };
  }

  const clean: PostAttachment[] = [];
  for (const item of parsedList.data) {
    const normalizedPath = item.path.replace(/^\/+/, '');
    if (normalizedPath.includes('..') || !normalizedPath.startsWith(expectedPrefix)) {
      return { ok: false, error: 'Attachment path does not belong to this publisher.' };
    }

    const mimeCheck = classifyAttachmentMime(item.mimeType, item.size);
    if (!mimeCheck.ok) {
      return { ok: false, error: mimeCheck.error };
    }
    if (mimeCheck.kind !== item.kind) {
      return { ok: false, error: 'Attachment type mismatch.' };
    }

    clean.push({
      id: item.id,
      kind: mimeCheck.kind,
      path: normalizedPath,
      name: item.name,
      mimeType: item.mimeType,
      size: item.size,
    });
  }

  return { ok: true, attachments: clean };
}

export function normalizeAttachments(raw: unknown): PostAttachment[] {
  if (!Array.isArray(raw)) return [];
  const valid: PostAttachment[] = [];
  for (const item of raw) {
    const parsed = attachmentSchema.safeParse(item);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

export async function createSignedAttachmentMap(
  supabase: SupabaseClient,
  paths: string[],
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  const urlMap = new Map<string, string>();
  if (uniquePaths.length === 0) return urlMap;

  const { data, error } = await supabase.storage
    .from('post-attachments')
    .createSignedUrls(uniquePaths, 3600);

  if (error || !data) return urlMap;

  for (const entry of data) {
    if (entry.path && entry.signedUrl) {
      urlMap.set(entry.path, entry.signedUrl);
    }
  }

  return urlMap;
}

export function resolvePostAttachments(
  raw: unknown,
  signedMap: Map<string, string>,
): ResolvedPostAttachment[] {
  return normalizeAttachments(raw).map((att) => ({
    ...att,
    signedUrl: signedMap.get(att.path) ?? null,
  }));
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
