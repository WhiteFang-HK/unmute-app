import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase';
import { C, F } from '@/theme';

// The app's front door: sends each person to the right place.
export default function Index() {
  const { session, profile, profileFailed, refreshProfile, signOut } = useAuth();
  const [slow, setSlow] = useState(false);

  // If the profile hasn't arrived after a few seconds, offer a way out instead of spinning forever.
  useEffect(() => {
    setSlow(false);
    if (!session || profile) return;
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, [session, profile]);

  if (!isConfigured) return <Redirect href="/setup-needed" />;
  if (!session) return <Redirect href="/welcome" />;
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
          <Button label="Sign out" kind="secondary" onPress={signOut} />
        </View>
      </Screen>
    );
  }
  if (profile.status === 'suspended') return <Redirect href="/restricted" />;
  if (profile.onboarding_step !== 'done') return <Redirect href="/onboarding" />;
  return <Redirect href="/home" />;
}
