// Building blocks for the staff dashboard pages.
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';

import { C, F } from '@/theme';

export function DashPage({
  title,
  sub,
  right,
  children,
  refreshing,
  onRefresh,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <ScrollView
      contentContainerStyle={{ padding: 24, gap: 16, width: '100%', maxWidth: 1180, alignSelf: 'center' }}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={C.ember} /> : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ flexShrink: 1 }}>
          <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 28, letterSpacing: -0.6, color: C.text }}>
            {title}
          </Text>
          {sub ? <Text style={{ fontFamily: F.body, fontSize: 14, color: C.muted, marginTop: 4 }}>{sub}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </ScrollView>
  );
}

/** One number with a label, for the overview. */
export function Stat({ label, value, hint, tone = C.text }: { label: string; value: string | number | null; hint?: string; tone?: string }) {
  return (
    <View
      accessibilityLabel={`${label}: ${value ?? 'not enough data'}${hint ? `. ${hint}` : ''}`}
      style={{ flexGrow: 1, flexBasis: 200, padding: 16, borderRadius: 16, backgroundColor: C.surface, gap: 4 }}>
      <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.muted }}>{label}</Text>
      <Text style={{ fontFamily: F.display, fontSize: 30, letterSpacing: -0.5, color: tone }}>{value ?? '—'}</Text>
      {hint ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{hint}</Text> : null}
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ fontFamily: F.heavy, fontSize: 12, letterSpacing: 1.2, color: C.muted }}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

/** A simple row-based table that wraps on narrow screens. */
export function Row({ children, last }: { children: ReactNode; last?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: C.line,
      }}>
      {children}
    </View>
  );
}

export function Cell({ children, w, grow }: { children: ReactNode; w?: number; grow?: boolean }) {
  return <View style={{ width: w, flexGrow: grow ? 1 : 0, flexShrink: 1, minWidth: w ? undefined : 160 }}>{children}</View>;
}

export function Pill({ label, tone = C.soft }: { label: string; tone?: string }) {
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 1, borderColor: tone }}>
      <Text style={{ fontFamily: F.bold, fontSize: 11, letterSpacing: 0.4, color: tone }}>{label}</Text>
    </View>
  );
}

export const tableBox = { borderRadius: 16, backgroundColor: C.surface, overflow: 'hidden' } as const;
