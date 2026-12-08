import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, ErrorText, Eyebrow, Field, Header, Screen, Title } from '@/components/ui';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/theme';

const MAX_MISSES = 5;
const LOCK_MS = 5 * 60 * 1000;

export default function Verify() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(30);
  const [misses, setMisses] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const locked = lockedUntil > now;

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // While locked, tick once a second so the button unlocks by itself.
  useEffect(() => {
    if (!locked) return;
    const t = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [locked, now]);

  async function verify() {
    if (locked) return;
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' });
    setBusy(false);
    if (e) {
      const wrong = /expired|invalid/i.test(e.message);
      if (wrong) {
        const n = misses + 1;
        setMisses(n);
        if (n >= MAX_MISSES) {
          setLockedUntil(Date.now() + LOCK_MS);
          setNow(Date.now());
          setMisses(0);
          setCode('');
          return setError('Too many wrong codes. Please try again in 5 minutes, or request a new code then.');
        }
        return setError(`That code is wrong or has expired. ${MAX_MISSES - n} ${MAX_MISSES - n === 1 ? 'try' : 'tries'} left.`);
      }
      return setError(friendlyError(e));
    }
    router.replace('/');
  }

  async function resend() {
    setError(null);
    const { error: e } = await supabase.auth.signInWithOtp({ email });
    if (e) {
      setError(friendlyError(e));
      const s = e.message.match(/after (\d+) seconds?/i);
      if (s) setWait(Number(s[1]));
      return;
    }
    setWait(60);
    setCode('');
  }

  return (
    <Screen footer={<Button
          label={locked ? `Try again in ${Math.ceil((lockedUntil - now) / 60000)} min` : 'Verify & continue'}
          onPress={verify}
          loading={busy}
          disabled={locked || code.trim().length < 6}
        />}>
      <Header back />
      <View style={{ gap: 14, marginTop: 12 }}>
        <Eyebrow>Step 1 of 5</Eyebrow>
        <Title>Enter the code we just sent.</Title>
        <Body>Sent to {email}. Check spam if it isn&apos;t there in a minute.</Body>
        <Field
          label="Code"
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 8))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          placeholder="••••••"
          maxLength={8}
          autoFocus
        />
        <ErrorText>{error}</ErrorText>
        <Pressable accessibilityRole="button" disabled={wait > 0 || locked} onPress={resend}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: wait > 0 || locked ? C.muted : C.ember }}>
            {wait > 0 ? `Resend code in 0:${String(wait).padStart(2, '0')}` : 'Resend code'}
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}
