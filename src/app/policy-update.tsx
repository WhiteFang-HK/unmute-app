import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, ErrorText, Eyebrow, Screen, Small, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PRIVACY_SUMMARY, PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/theme';

// US-PRIV-01: shown when a member has not accepted the current Terms and Privacy notice
// (existing members, or after either changes). Nothing else opens until they accept.
export default function PolicyUpdate() {
  const { signOut } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('accept_legal', { p_terms: TERMS_VERSION, p_privacy: PRIVACY_VERSION });
    setBusy(false);
    if (error) {
      if (error.message.includes('POLICY_CHANGED')) return setErr('These terms have just changed. Please update the app, then try again.');
      return setErr(friendlyError(error));
    }
    router.replace({ pathname: '/', params: { legal: 'ok' } });
  }

  const link = (label: string, doc: 'privacy' | 'terms') => (
    <Text accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc } })} style={{ color: C.ember, fontFamily: F.semi }}>
      {label}
    </Text>
  );

  return (
    <Screen
      footer={
        <View style={{ gap: 10 }}>
          <Button label="Continue" onPress={accept} loading={busy} disabled={!agreed} />
          <Button label="Sign out" kind="secondary" onPress={() => signOut()} />
        </View>
      }>
      <View style={{ gap: 14, marginTop: 24 }}>
        <Eyebrow>Before you go on</Eyebrow>
        <Title>Our Terms and Privacy notice.</Title>
        <Body>Please read how UNMUTE works and how we look after your data. In short:</Body>
        {PRIVACY_SUMMARY.map((p, i) => (
          <Body key={i} style={{ fontSize: 15, lineHeight: 22 }}>
            • {p}
          </Body>
        ))}
        <Body>
          Read the full {link('Terms', 'terms')} and {link('Privacy notice', 'privacy')}.
        </Body>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agreed }}
          onPress={() => setAgreed(!agreed)}
          style={{ flexDirection: 'row', gap: 12, marginTop: 6, padding: 14, borderRadius: 16, backgroundColor: C.surface }}>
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
            }}>
            {agreed ? <Text style={{ color: C.ink, fontFamily: F.heavy, fontSize: 13 }}>✓</Text> : null}
          </View>
          <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.text }}>
            I accept the Terms and the Privacy notice.
          </Text>
        </Pressable>
        <ErrorText>{err}</ErrorText>
        <Small>Version {TERMS_VERSION} of the Terms, version {PRIVACY_VERSION} of the Privacy notice.</Small>
      </View>
    </Screen>
  );
}
