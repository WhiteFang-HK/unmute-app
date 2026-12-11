import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { clearReturnTo, peekReturnTo } from '@/lib/return-to';
import { ADMIN_SITE } from '@/lib/site';
import { isConfigured } from '@/lib/supabase';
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
  if (profile.onboarding_step !== 'done') return <Redirect href="/onboarding" />;
  if (returnTo) return <Redirect href={returnTo as never} />;
  return <Redirect href="/home" />;
}
