import {
  evaluateCompletionScore,
  type CompletionScoreResult,
  type FieldScoreRule,
} from '@algorithms/profile-scoring';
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

export type ProfileCompletionSummary = CompletionScoreResult;

const COMPLETION_RULES: readonly FieldScoreRule<ProfileCompletionInput>[] = [
  {
    label: 'Display name',
    isComplete: (p) => Boolean(p.display_name && p.display_name.trim().length >= 2),
  },
  {
    label: 'Primary sport or game',
    isComplete: (p) => Boolean(p.discipline && p.discipline.trim().length > 0),
  },
  {
    label: 'Community role',
    isComplete: (p) => Boolean(p.role && p.role.trim().length > 0),
  },
  {
    label: 'Location',
    isComplete: (p) => Boolean(p.location && p.location.trim().length > 0),
  },
  {
    label: 'Short bio',
    isComplete: (p) => Boolean(p.bio && p.bio.trim().length > 0),
  },
  {
    label: 'Profile picture',
    isComplete: (p) => Boolean(p.avatar_path && p.avatar_path.trim().length > 0),
  },
];

export function calculateProfileCompletion(profile: ProfileCompletionInput): ProfileCompletionSummary {
  return evaluateCompletionScore(profile, COMPLETION_RULES);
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
