import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PRIVACY_VERSION, TERMS_VERSION, takePendingAcceptance } from '@/lib/legal';
import { clearReturnTo, peekReturnTo } from '@/lib/return-to';
import { ADMIN_SITE } from '@/lib/site';
import { isConfigured, supabase } from '@/lib/supabase';
import { C, F } from '@/theme';

// The app's front door: sends each person to the right place.
export default function Index() {
  const { session, profile, profileFailed, refreshProfile, signOut } = useAuth();
  // If the profile hasn't arrived after a few seconds, offer a way out instead of spinning forever.
  const waitingFor = session && !profile ? session.user.id : null;
  const [slowFor, setSlowFor] = useState<string | null>(null);
  // A dashboard link opened while signed out: go there once signed in and set up.
  const [returnTo] = useState(peekReturnTo);
  const ready = Boolean(profile && profile.status !== 'suspended' && profile.onboarding_step === 'done');
  useEffect(() => {
    if (ready && returnTo) clearReturnTo();
  }, [ready, returnTo]);
  const slow = waitingFor !== null && slowFor === waitingFor;
  // US-PRIV-01: members must have accepted the current Terms and Privacy notice.
  const legal = useLegalOk(!ADMIN_SITE && profile && profile.status !== 'suspended' ? profile.id : null);
  useEffect(() => {
    if (!waitingFor) return;
    const t = setTimeout(() => setSlowFor(waitingFor), 6000);
    return () => clearTimeout(t);
  }, [waitingFor]);

  if (!isConfigured) return <Redirect href="/setup-needed" />;
  if (!session) return <Redirect href={ADMIN_SITE ? '/sign-in' : '/welcome'} />;
  if (!profile) {
    if (!profileFailed && !slow) return <Loading />;
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: 14 }}>
          <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 28, color: C.text }}>
            We couldn&apos;t load your account.
          </Text>
          <Body>Check your internet connection and try again. If it keeps happening, sign out and back in.</Body>
          <Button label="Try again" onPress={() => refreshProfile()} />
          <Button label="Sign out" kind="secondary" onPress={() => signOut()} />
        </View>
      </Screen>
    );
  }
  if (ADMIN_SITE) {
    const staff = (profile.role === 'admin' || profile.role === 'moderator') && profile.status !== 'suspended';
    if (staff && profile.onboarding_step === 'done') return <Redirect href="/dashboard" />;
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: 14 }}>
          <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 28, color: C.text }}>
            This site is for UNMUTE staff.
          </Text>
          <Body>Your account doesn&apos;t have access to the dashboard. Members use the UNMUTE app.</Body>
          <Button label="Sign out" kind="secondary" onPress={() => signOut()} />
        </View>
      </Screen>
    );
  }
  if (profile.status === 'suspended') return <Redirect href="/restricted" />;
  if (legal === 'loading') return <Loading />;
  if (legal === 'needed') return <Redirect href="/policy-update" />;
  if (profile.onboarding_step !== 'done') return <Redirect href="/onboarding" />;
  if (returnTo) return <Redirect href={returnTo as never} />;
  return <Redirect href="/home" />;
}

// Remembered for this session once accepted, so the check runs once per sign-in.
const acceptedFor = new Set<string>();

function useLegalOk(uid: string | null): 'ok' | 'needed' | 'loading' {
  const { legal } = useLocalSearchParams<{ legal?: string }>();
  if (uid && legal === 'ok') acceptedFor.add(uid);
  const [result, setResult] = useState<{ uid: string; ok: boolean } | null>(null);
  const known = uid ? acceptedFor.has(uid) : true;
  useEffect(() => {
    if (!uid || known) return;
    let live = true;
    (async () => {
      const { data, error } = await supabase.rpc('my_legal_status');
      let ok = Boolean((data as { up_to_date?: boolean } | null)?.up_to_date);
      // Just created an account and ticked "I accept": record it now that the account exists.
      if (!error && !ok && takePendingAcceptance()) {
        const { error: accErr } = await supabase.rpc('accept_legal', { p_terms: TERMS_VERSION, p_privacy: PRIVACY_VERSION });
        ok = !accErr;
      }
      // If the check itself fails (offline), don't lock the member out; it runs again next time.
      if (error) ok = true;
      else if (ok) acceptedFor.add(uid);
      if (live) setResult({ uid, ok });
    })();
    return () => {
      live = false;
    };
  }, [uid, known]);
  if (!uid || known) return 'ok';
  if (!result || result.uid !== uid) return 'loading';
  return result.ok ? 'ok' : 'needed';
}
