import type { Session } from '@supabase/supabase-js';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { unregisterPush } from './push';
import { supabase } from './supabase';

export type Profile = {
  id: string;
  display_name: string | null;
  age_range: string | null;
  gender: string | null;
  city: string | null;
  language: 'en' | 'hi';
  bio: string | null;
  community_on: boolean;
  friendship_on: boolean;
  dating_on: boolean;
  care_on: boolean;
  discovery_paused: boolean;
  show_age: boolean;
  show_city: boolean;
  tour_seen: boolean;
  photo_path: string | null;
  photo_visibility: 'members' | 'connections';
  dating_intent: 'friendship_first' | 'long_term' | 'open' | null;
  onboarding_step: 'basics' | 'stage' | 'interests' | 'pillars' | 'done';
  role: 'member' | 'moderator' | 'admin' | 'professional';
  status: 'active' | 'restricted' | 'suspended';
  /** Set while the member has paused their account (US-M03-05). */
  deactivated_at: string | null;
};

type AuthState = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  /** True when the profile couldn't be loaded (e.g. no connection). */
  profileFailed: boolean;
  refreshProfile: () => Promise<Profile | null>;
  /** Signs out this device, or every device when `everywhere` is true. */
  signOut: (opts?: { everywhere?: boolean }) => Promise<void>;
  /** Hides the member everywhere and signs out of every device. Signing in again undoes it. */
  pauseAccount: () => Promise<void>;
  /** True right after a paused member signs back in, until dismissed. */
  welcomeBack: boolean;
  dismissWelcomeBack: () => void;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileFailed, setProfileFailed] = useState(false);
  const [welcomeBack, setWelcomeBack] = useState(false);

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) {
      setProfile(null);
      return null;
    }
    // Your own full profile (other members only ever see the public fields).
    const { data, error } = await supabase.rpc('my_profile');
    const me = ((data as Profile[] | null) ?? [])[0] ?? null;
    if (!me && !error) {
      // Signed in on this device, but the account no longer exists (deleted here, on another
      // device, or by staff). Check with the server and sign this device out if so.
      const { error: userErr } = await supabase.auth.getUser();
      if (userErr) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        setSession(null);
      }
    }
    if (me?.deactivated_at) {
      // Signing in again ends a pause.
      const { data: resumed } = await supabase.rpc('reactivate_account');
      if (resumed) setWelcomeBack(true);
      me.deactivated_at = null;
    }
    // For pilot metrics: one timestamp per member, rounded to the hour (no activity detail).
    if (me) supabase.rpc('touch_last_seen').then(() => {});
    setProfileFailed(Boolean(error));
    setProfile(me);
    return me;
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // Supabase advises against awaiting inside this callback.
      setTimeout(() => loadProfile(s?.user.id), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const value: AuthState = {
    ready,
    session,
    profile,
    profileFailed,
    refreshProfile: () => loadProfile(session?.user.id),
    signOut: async (opts) => {
      await unregisterPush().catch(() => {});
      await supabase.auth.signOut({ scope: opts?.everywhere ? 'global' : 'local' });
      setProfile(null);
      router.replace('/');
    },
    pauseAccount: async () => {
      const { error } = await supabase.rpc('deactivate_account');
      if (error) throw error;
      await unregisterPush().catch(() => {});
      await supabase.auth.signOut({ scope: 'global' });
      setProfile(null);
      router.replace('/');
    },
    welcomeBack,
    dismissWelcomeBack: () => setWelcomeBack(false),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
