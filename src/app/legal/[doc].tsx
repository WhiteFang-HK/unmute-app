import { useLocalSearchParams } from 'expo-router';
import { Linking, Text, View } from 'react-native';

import { LegalText } from '@/components/legal-text';
import { Body, Card, Header, Screen, Small, Title } from '@/components/ui';
import { LEGAL_UPDATED, PRIVACY, PRIVACY_EMAIL, PRIVACY_SUMMARY, PRIVACY_VERSION, TERMS, TERMS_VERSION } from '@/lib/legal';
import { C, F } from '@/theme';

// US-PRIV-01: the Privacy notice and Terms, readable by anyone, signed in or not.
export default function LegalDocScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const privacy = doc !== 'terms';
  return (
    <Screen>
      <Header eyebrow={`Version ${privacy ? PRIVACY_VERSION : TERMS_VERSION} · ${LEGAL_UPDATED}`} />
      <Title style={{ marginTop: 8 }}>{privacy ? 'Privacy notice.' : 'Terms of use.'}</Title>
      {privacy ? (
        <Card style={{ marginTop: 16, gap: 8 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>In short</Text>
          {PRIVACY_SUMMARY.map((p, i) => (
            <Body key={i} style={{ fontSize: 14, lineHeight: 21 }}>
              • {p}
            </Body>
          ))}
        </Card>
      ) : (
        <Body style={{ marginTop: 10 }}>The rules for using UNMUTE. Please read them with the Privacy notice.</Body>
      )}
      <View style={{ marginTop: 24 }}>
        <LegalText sections={privacy ? PRIVACY : TERMS} />
      </View>
      <Small style={{ marginTop: 28, marginBottom: 12 }}>
        Questions?{' '}
        <Text
          accessibilityRole="link"
          onPress={() => Linking.openURL(`mailto:${PRIVACY_EMAIL}`)}
          style={{ color: C.ember, fontFamily: F.semi }}>
          {PRIVACY_EMAIL}
        </Text>
      </Small>
    </Screen>
  );
}
