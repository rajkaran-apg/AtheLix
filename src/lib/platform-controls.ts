import type { SupabaseClient } from '@supabase/supabase-js';

export type PlatformControls = {
  maintenance_mode: boolean;
  signups_paused: boolean;
  publishing_paused: boolean;
  notifications_paused: boolean;
  maintenance_message: string | null;
  updated_at: string | null;
};

export const DEFAULT_PLATFORM_CONTROLS: PlatformControls = {
  maintenance_mode: false,
  signups_paused: false,
  publishing_paused: false,
  notifications_paused: false,
  maintenance_message: null,
  updated_at: null,
};

export async function getPlatformControls(supabase: SupabaseClient | null): Promise<PlatformControls> {
  if (!supabase) return DEFAULT_PLATFORM_CONTROLS;
  try {
    const { data, error } = await supabase
      .from('platform_controls')
      .select('maintenance_mode,signups_paused,publishing_paused,notifications_paused,maintenance_message,updated_at')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) return DEFAULT_PLATFORM_CONTROLS;
    return {
      maintenance_mode: Boolean(data.maintenance_mode),
      signups_paused: Boolean(data.signups_paused),
      publishing_paused: Boolean(data.publishing_paused),
      notifications_paused: Boolean(data.notifications_paused),
      maintenance_message: data.maintenance_message ?? null,
      updated_at: data.updated_at ?? null,
    };
  } catch {
    return DEFAULT_PLATFORM_CONTROLS;
  }
}
