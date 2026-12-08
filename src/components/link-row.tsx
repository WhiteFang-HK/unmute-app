import { Feather } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Small } from '@/components/ui';
import { C, F } from '@/theme';

/** A tappable settings row: icon, title, one line of explanation, chevron. */
export function LinkRow({
  icon,
  title,
  sub,
  onPress,
  danger,
  last,
  disabled,
}: {
  icon: ComponentProps<typeof Feather>['name'];
  title: string;
  sub: string;
  onPress: () => void;
  danger?: boolean;
  last?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.line, opacity: disabled ? 0.5 : 1 }}>
      <Feather name={icon} size={18} color={danger ? C.emberLight : C.soft} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: danger ? C.emberLight : C.text }}>{title}</Text>
        <Small style={{ fontSize: 12, marginTop: 2 }}>{sub}</Small>
      </View>
      <Feather name="chevron-right" size={18} color={C.muted} />
    </Pressable>
  );
}
