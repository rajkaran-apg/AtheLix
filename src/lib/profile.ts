import { getSupabaseConfig } from '@/lib/supabase/config';

export const PROFILE_DISCIPLINES = [
  'Football',
  'Basketball',
  'Cricket',
  'Badminton',
  'Athletics',
  'Track & Field',
  'Soccer',
  'VALORANT',
  'Counter-Strike 2',
  'League of Legends',
  'Rocket League',
  'Other',
] as const;

export const PROFILE_ROLES = [
  'Player',
  'Coach',
  'Team manager',
  'Organizer',
  'Analyst',
  'Fan / supporter',
  'Other',
] as const;

export type ProfileCompletionInput = {
  display_name?: string | null;
  discipline?: string | null;
  role?: string | null;
  location?: string | null;
  bio?: string | null;
  avatar_path?: string | null;
};

export type ProfileCompletionSummary = {
  percent: number;
  completedCount: number;
  totalCount: number;
  missingLabels: string[];
};

const COMPLETION_CHECKS: {
  key: keyof ProfileCompletionInput;
  label: string;
  valid: (value: string | null | undefined) => boolean;
}[] = [
  { key: 'display_name', label: 'Display name', valid: (v) => Boolean(v && v.trim().length >= 2) },
  { key: 'discipline', label: 'Primary sport or game', valid: (v) => Boolean(v && v.trim().length > 0) },
  { key: 'role', label: 'Community role', valid: (v) => Boolean(v && v.trim().length > 0) },
  { key: 'location', label: 'Location', valid: (v) => Boolean(v && v.trim().length > 0) },
  { key: 'bio', label: 'Short bio', valid: (v) => Boolean(v && v.trim().length > 0) },
  { key: 'avatar_path', label: 'Profile picture', valid: (v) => Boolean(v && v.trim().length > 0) },
];

export function calculateProfileCompletion(profile: ProfileCompletionInput): ProfileCompletionSummary {
  const missingLabels: string[] = [];
  let completedCount = 0;

  for (const field of COMPLETION_CHECKS) {
    if (field.valid(profile[field.key])) {
      completedCount += 1;
    } else {
      missingLabels.push(field.label);
    }
  }

  const totalCount = COMPLETION_CHECKS.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return {
    percent,
    completedCount,
    totalCount,
    missingLabels,
  };
}

export function getAvatarPublicUrl(avatarPath: string | null | undefined): string | null {
  if (!avatarPath) return null;
  if (avatarPath.startsWith('http://') || avatarPath.startsWith('https://')) {
    return avatarPath;
  }
  const config = getSupabaseConfig();
  if (!config) return null;
  const cleanPath = avatarPath.replace(/^\/+/, '');
  return `${config.url}/storage/v1/object/public/avatars/${cleanPath}`;
}
