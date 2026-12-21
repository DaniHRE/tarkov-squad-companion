import type { SupabaseClient } from '@supabase/supabase-js';
import type { Config } from '../types';

export interface AccountPreferences {
  version: 1;
  autoProcessExisting: boolean;
  positionUpdateThrottleMs: number;
  enableQuestTracking: boolean;
  tarkovTrackerGameMode: 'pvp' | 'pve';
  updateSettings: {
    enableAutoCheck: boolean;
    checkIntervalHours: number;
    updateChannel: 'stable' | 'beta';
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function accountPreferencesFromConfig(config: Config): AccountPreferences {
  return {
    version: 1,
    autoProcessExisting: config.autoProcessExisting,
    positionUpdateThrottleMs: config.positionUpdateThrottleMs,
    enableQuestTracking: config.enableQuestTracking,
    tarkovTrackerGameMode: config.tarkovTrackerGameMode === 'pve' ? 'pve' : 'pvp',
    updateSettings: {
      enableAutoCheck: config.updateSettings.enableAutoCheck,
      checkIntervalHours: config.updateSettings.checkIntervalHours,
      updateChannel: config.updateSettings.updateChannel === 'beta' ? 'beta' : 'stable',
    },
  };
}

export function accountPreferencesFromValue(value: unknown): Partial<AccountPreferences> {
  if (!isRecord(value) || value.version !== 1) return {};
  const result: Partial<AccountPreferences> = { version: 1 };
  if (typeof value.autoProcessExisting === 'boolean') result.autoProcessExisting = value.autoProcessExisting;
  if (typeof value.enableQuestTracking === 'boolean') result.enableQuestTracking = value.enableQuestTracking;
  if (typeof value.positionUpdateThrottleMs === 'number' && Number.isInteger(value.positionUpdateThrottleMs)
    && value.positionUpdateThrottleMs >= 100 && value.positionUpdateThrottleMs <= 10000) {
    result.positionUpdateThrottleMs = value.positionUpdateThrottleMs;
  }
  if (value.tarkovTrackerGameMode === 'pvp' || value.tarkovTrackerGameMode === 'pve') {
    result.tarkovTrackerGameMode = value.tarkovTrackerGameMode;
  }
  if (isRecord(value.updateSettings)) {
    const settings: AccountPreferences['updateSettings'] = {
      enableAutoCheck: typeof value.updateSettings.enableAutoCheck === 'boolean' ? value.updateSettings.enableAutoCheck : true,
      checkIntervalHours: typeof value.updateSettings.checkIntervalHours === 'number'
        && Number.isInteger(value.updateSettings.checkIntervalHours)
        && value.updateSettings.checkIntervalHours >= 1 && value.updateSettings.checkIntervalHours <= 168
        ? value.updateSettings.checkIntervalHours : 24,
      updateChannel: value.updateSettings.updateChannel === 'beta' ? 'beta' : 'stable',
    };
    result.updateSettings = settings;
  }
  return result;
}

export function applyAccountPreferences(config: Config, value: unknown): Config {
  const preferences = accountPreferencesFromValue(value);
  return {
    ...config,
    ...(preferences.autoProcessExisting === undefined ? {} : { autoProcessExisting: preferences.autoProcessExisting }),
    ...(preferences.positionUpdateThrottleMs === undefined ? {} : { positionUpdateThrottleMs: preferences.positionUpdateThrottleMs }),
    ...(preferences.enableQuestTracking === undefined ? {} : { enableQuestTracking: preferences.enableQuestTracking }),
    ...(preferences.tarkovTrackerGameMode === undefined ? {} : { tarkovTrackerGameMode: preferences.tarkovTrackerGameMode }),
    ...(preferences.updateSettings === undefined ? {} : { updateSettings: { ...config.updateSettings, ...preferences.updateSettings } }),
  };
}

export async function syncAccountPreferences(client: SupabaseClient, config: Config): Promise<Config> {
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw new Error(authError.message);
  if (!authData.user) return config;

  const { data, error } = await client
    .from('user_preferences')
    .select('settings')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);

  if (!data) {
    const initial = accountPreferencesFromConfig(config);
    const { error: insertError } = await client.from('user_preferences').upsert({
      user_id: authData.user.id,
      settings: initial,
    }, { onConflict: 'user_id' });
    if (insertError) throw new Error(insertError.message);
    return config;
  }

  return applyAccountPreferences(config, data.settings);
}

export async function saveAccountPreferences(client: SupabaseClient, config: Config): Promise<boolean> {
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw new Error(authError.message);
  if (!authData.user) return false;

  const { error } = await client.from('user_preferences').upsert({
    user_id: authData.user.id,
    settings: accountPreferencesFromConfig(config),
  }, { onConflict: 'user_id' });
  if (error) throw new Error(error.message);
  return true;
}
