// Discovery filters and dating preferences (US-M09-02, US-M11-02).
import { supabase } from './supabase';

export type DiscoveryPrefs = {
  friend_age_min: number | null;
  friend_age_max: number | null;
  friend_cities: string[] | null;
  friend_language: 'en' | 'hi' | null;
  dating_age_min: number | null;
  dating_age_max: number | null;
  dating_cities: string[] | null;
};

export const EMPTY_PREFS: DiscoveryPrefs = {
  friend_age_min: null,
  friend_age_max: null,
  friend_cities: null,
  friend_language: null,
  dating_age_min: null,
  dating_age_max: null,
  dating_cities: null,
};

export async function loadPrefs(): Promise<DiscoveryPrefs> {
  const { data, error } = await supabase
    .from('discovery_prefs')
    .select('friend_age_min, friend_age_max, friend_cities, friend_language, dating_age_min, dating_age_max, dating_cities')
    .maybeSingle();
  if (error) throw error;
  return { ...EMPTY_PREFS, ...(data ?? {}) };
}

export async function savePrefs(uid: string, patch: Partial<DiscoveryPrefs>) {
  const current = await loadPrefs();
  const { error } = await supabase
    .from('discovery_prefs')
    .upsert({ ...current, ...patch, user_id: uid, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export function friendFiltersActive(p: DiscoveryPrefs) {
  return Boolean(p.friend_age_min || p.friend_age_max || p.friend_cities?.length || p.friend_language);
}
