import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, ErrorText, Eyebrow, Field, Header, Screen, Small, Title } from '@/components/ui';
import { markAccepted } from '@/lib/legal';
import { ADMIN_SITE } from '@/lib/site';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/theme';

// Sign-in: a one-time code by email (sent through Resend), with password as a fallback.
// Without a verified domain, Resend only delivers to the Resend account owner's address.
export default function SignIn() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'create' | 'signin'>(ADMIN_SITE || params.mode === 'signin' ? 'signin' : 'create');
  const [usePassword, setUsePassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const creating = mode === 'create';
  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
  const valid = emailOk && (!usePassword || password.length >= (creating ? 10 : 6)) && (!creating || agreed);

  async function go() {
    setBusy(true);
    setError(null);
    const e = email.trim().toLowerCase();
    // Recorded on the server once the account exists (US-PRIV-01).
    if (creating && agreed) markAccepted();
    if (!usePassword) {
      const { error: otpErr } = await supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: !ADMIN_SITE } });
      setBusy(false);
      if (otpErr) return setError(friendlyError(otpErr));
      return router.push({ pathname: '/verify', params: { email: e } });
    }
    const { data, error: err } = creating
      ? await supabase.auth.signUp({ email: e, password })
      : await supabase.auth.signInWithPassword({ email: e, password });
    setBusy(false);
    if (err) {
      if (err.message.includes('already registered')) return setError('You already have an account. Switch to "Sign in" below.');
      if (err.message.includes('Invalid login')) return setError('Email or password is wrong.');
      return setError(friendlyError(err));
    }
    // With "Confirm email" on, a new account has no session until the emailed code is entered.
    if (!data.session) {
      if (creating) return router.push({ pathname: '/verify', params: { email: e } });
      return setError('Please confirm your email first. We have sent you a code.');
    }
    router.replace('/');
  }

  return (
    <Screen footer={<Button label={!usePassword ? 'Email me a code' : creating ? 'Create my account' : 'Sign in'} onPress={go} loading={busy} disabled={!valid} />}>
      <Header back />
      <View style={{ gap: 14, marginTop: 12 }}>
        <Eyebrow>{ADMIN_SITE ? 'UNMUTE staff' : creating ? 'Step 1 of 5' : 'Welcome back'}</Eyebrow>
        <Title>{ADMIN_SITE ? 'Dashboard sign-in.' : creating ? 'Create your account.' : 'Sign in.'}</Title>
        <Body>{usePassword ? (creating ? 'Use at least 10 characters.' : 'Enter your password.') : "We'll email you a sign-in code. It works for 10 minutes."}</Body>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        {usePassword ? (
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={creating ? 'new-password' : 'current-password'}
          placeholder={creating ? 'At least 10 characters' : 'Your password'}
          onSubmitEditing={() => valid && go()}
        />
        ) : null}
        {creating ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            onPress={() => setAgreed(!agreed)}
            style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginTop: 4 }}>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: agreed ? C.ember : '#4A454C',
                backgroundColor: agreed ? C.ember : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 1,
              }}>
              {agreed ? <Text style={{ color: C.ink, fontFamily: F.heavy, fontSize: 13 }}>✓</Text> : null}
            </View>
            <Text style={{ flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.softer }}>
              I accept the{' '}
              <Text accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })} style={{ color: C.ember, fontFamily: F.semi }}>
                Terms
              </Text>{' '}
              and{' '}
              <Text accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })} style={{ color: C.ember, fontFamily: F.semi }}>
                Privacy notice
              </Text>
              . I understand UNMUTE is for adults aged 30 and above.
            </Text>
          </Pressable>
        ) : null}
        <ErrorText>{error}</ErrorText>
        {ADMIN_SITE ? null : (
        <Pressable accessibilityRole="button" onPress={() => { setMode(creating ? 'signin' : 'create'); setError(null); }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.ember }}>
            {creating ? 'I already have an account' : "I'm new here. Create an account"}
          </Text>
        </Pressable>
        )}
        <Pressable accessibilityRole="button" onPress={() => { setUsePassword(!usePassword); setError(null); }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.soft }}>
            {usePassword ? 'Email me a code instead' : 'Use a password instead'}
          </Text>
        </Pressable>
        <Small>Your email is only used to keep accounts accountable. Never shown.</Small>
      </View>
    </Screen>
  );
}
