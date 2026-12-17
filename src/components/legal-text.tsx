import { Text, View } from 'react-native';

import { Body } from '@/components/ui';
import { type Section } from '@/lib/legal';
import { C, F } from '@/theme';

/** The sections of the Privacy notice or Terms, as readable text. */
export function LegalText({ sections }: { sections: Section[] }) {
  return (
    <View style={{ gap: 22 }}>
      {sections.map((sec) => (
        <View key={sec.heading} style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 19, color: C.text }}>
            {sec.heading}
          </Text>
          {sec.body.map((p, i) => (
            <Body key={i} style={{ fontSize: 15, lineHeight: 23 }}>
              {p}
            </Body>
          ))}
        </View>
      ))}
    </View>
  );
}
