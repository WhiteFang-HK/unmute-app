// Account & help (US-M03-05, US-M19-03): consents, sign out everywhere, pause, support.
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { LinkRow } from '@/components/link-row';
import { Body, ErrorText, Header, Screen, confirmAction } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/supabase';
import { C } from '@/theme';

export default function Account() {
  const { signOut, pauseAccount } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function signOutEverywhere() {
    confirmAction(
      'Sign out of all devices?',
      'You will be signed out here and on every phone or computer where you use UNMUTE. Use this if you think someone else can open your account.',
      'Sign out everywhere',
      async () => {
        setBusy(true);
        setErr(null);
        try {
          await signOut({ everywhere: true });
        } catch (e) {
          setErr(friendlyError(e));
          setBusy(false);
        }
      },
    );
  }

  function pause() {
    confirmAction(
      'Pause your account?',
      'Other members will not see your profile, posts, replies or chats, and you will be signed out on every device. Nothing is deleted. Sign in again any time to come back.',
      'Pause my account',
      async () => {
        setBusy(true);
        setErr(null);
        try {
          await pauseAccount();
        } catch (e) {
          setErr(friendlyError(e));
          setBusy(false);
        }
      },
    );
  }

  return (
    <Screen>
      <Header title="Account & help" />
      <Body style={{ marginTop: 8 }}>Manage how you are signed in, step away for a while, or ask the UNMUTE team for help.</Body>
      <View style={{ borderRadius: 18, backgroundColor: C.surface, paddingHorizontal: 14, marginTop: 16 }}>
        <LinkRow icon="life-buoy" title="Contact support" sub="Tell us about a problem, a safety worry or an idea" onPress={() => router.push('/support')} />
        <LinkRow icon="check-square" title="My consents" sub="What you agreed to, which version and when" onPress={() => router.push('/consent-history')} />
        <LinkRow icon="log-out" title="Sign out of all devices" sub="Ends every session, including this one" onPress={signOutEverywhere} disabled={busy} />
        <LinkRow
          icon="pause-circle"
          title="Pause my account"
          sub="Hide everything you've shared until you sign in again"
          onPress={pause}
          disabled={busy}
          last
        />
      </View>
      <ErrorText>{err}</ErrorText>
    </Screen>
  );
}
