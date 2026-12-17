import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope';
import { DarkTheme, ThemeProvider, router, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Loading, Screen } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { installErrorHandlers, reportError, setCurrentScreen } from '@/lib/monitoring';
import { listenForTaps, registerForPush } from '@/lib/push';
import { rememberDashboardVisit } from '@/lib/return-to';
import { isConfigured } from '@/lib/supabase';
import { C, F } from '@/theme';

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: C.ink, card: C.ink, text: C.text, primary: C.ember, border: C.line },
};

// Must run before the router redirects a signed-out visitor away from /dashboard.
rememberDashboardVisit();
installErrorHandlers();

// US-OPS-02: a crash in any screen shows this instead of a blank page, and is reported.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const path = usePathname();
  useEffect(() => {
    setCurrentScreen(path);
    reportError(error, true);
  }, [error, path]);
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: 14 }}>
        <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 28, color: C.text }}>
          Something went wrong.
        </Text>
        <Body>Sorry about that. We have been told about it. You can try again, or go back to the start.</Body>
        <Button label="Try again" onPress={() => retry()} />
        <Button label="Go home" kind="secondary" onPress={() => router.replace('/')} />
      </View>
    </Screen>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_800ExtraBold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <AuthProvider>{fontsLoaded ? <Routes /> : <Loading />}</AuthProvider>
    </ThemeProvider>
  );
}

function Routes() {
  const { ready, session, profile } = useAuth();
  const path = usePathname();
  useEffect(() => setCurrentScreen(path), [path]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Phone push: open the right screen on tap; re-register quietly if already allowed.
  const uid = session?.user.id;
  useEffect(() => listenForTaps(), []);
  useEffect(() => {
    if (uid) registerForPush(false);
  }, [uid]);

  if (!ready) return <Loading />;

  const signedIn = Boolean(session);
  const onboarded = profile?.onboarding_step === 'done';
  const suspended = profile?.status === 'suspended';

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.ink } }}>
      <Stack.Screen name="index" />
      {/* Shown only until .env.local is filled in */}
      <Stack.Protected guard={!isConfigured}>
        <Stack.Screen name="setup-needed" />
      </Stack.Protected>

      <Stack.Protected guard={isConfigured && !signedIn}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="verify" />
      </Stack.Protected>

      <Stack.Protected guard={isConfigured && signedIn && !onboarded}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>

      {/* Suspended members only see their status and the appeal form */}
      <Stack.Protected guard={isConfigured && signedIn}>
        <Stack.Screen name="restricted" />
        <Stack.Screen name="policy-update" options={{ gestureEnabled: false }} />
        <Stack.Screen name="support" options={{ presentation: 'modal' }} />
      </Stack.Protected>

      <Stack.Protected guard={isConfigured && signedIn && onboarded && !suspended}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="group/[id]" />
        <Stack.Screen name="post/[id]" />
        <Stack.Screen name="compose" options={{ presentation: 'modal' }} />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="requests" />
        <Stack.Screen name="dating-policy" />
        <Stack.Screen name="report" options={{ presentation: 'modal' }} />
        <Stack.Screen name="care" />
        <Stack.Screen name="care-journey" />
        <Stack.Screen name="article/[id]" />
        <Stack.Screen name="professional/[id]" />
        <Stack.Screen name="edit-profile" />
        <Stack.Screen name="blocked" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="preview" />
        <Stack.Screen name="delete-account" options={{ presentation: 'modal' }} />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="notification-settings" />
        <Stack.Screen name="friends" />
        <Stack.Screen name="group-moderate/[id]" />
        <Stack.Screen name="account" />
        <Stack.Screen name="consent-history" />
        <Stack.Screen name="privacy-requests" />
        <Stack.Screen name="dashboard" />
        <Stack.Screen name="friend-filters" />
        <Stack.Screen name="dating-preferences" />
        <Stack.Screen name="tour" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
      </Stack.Protected>

      {/* Reachable by anyone who failed the 30+ check */}
      <Stack.Screen name="not-eligible" />
      {/* Privacy notice and Terms: readable by anyone */}
      <Stack.Screen name="legal/[doc]" />
    </Stack>
  );
}
