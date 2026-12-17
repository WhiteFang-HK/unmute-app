// Admin web dashboard (US-M18-01): staff only; sidebar on wide screens, tabs on narrow ones.
import { Feather } from '@expo/vector-icons';
import { Slot, router, usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Body, Button, Loading, Logo } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ADMIN_SITE } from '@/lib/site';
import { C, F } from '@/theme';

type Icon = ComponentProps<typeof Feather>['name'];
const NAV: [string, string, Icon][] = [
  ['/dashboard', 'Overview', 'bar-chart-2'],
  ['/dashboard/members', 'Members', 'users'],
  ['/dashboard/groups', 'Groups', 'grid'],
  ['/dashboard/professionals', 'Professionals', 'briefcase'],
  ['/dashboard/moderation', 'Moderation', 'shield'],
  ['/dashboard/privacy', 'Privacy', 'lock'],
  ['/dashboard/audit', 'Audit log', 'list'],
  ['/dashboard/health', 'Health', 'activity'],
];

export default function DashboardLayout() {
  const { profile, signOut } = useAuth();
  const { width } = useWindowDimensions();
  const path = usePathname();
  const wide = width >= 900;

  if (!profile) return <Loading />;
  const staff = profile.role === 'admin' || profile.role === 'moderator';
  if (!staff) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.ink, padding: 24, justifyContent: 'center', alignItems: 'center' }}>
        <View style={{ maxWidth: 420, gap: 14 }}>
          <Logo />
          <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 28, color: C.text }}>
            Staff only
          </Text>
          <Body>The UNMUTE dashboard is for admins and moderators. Your account doesn&apos;t have access.</Body>
          {ADMIN_SITE ? null : <Button label="Back to the app" onPress={() => router.replace('/home')} />}
          <Button label="Sign out" kind="secondary" onPress={() => signOut()} />
        </View>
      </SafeAreaView>
    );
  }

  const active = (href: string) => (href === '/dashboard' ? path === '/dashboard' : path.startsWith(href));
  const nav = NAV.map(([href, label, icon]) => (
    <Pressable
      key={href}
      accessibilityRole="link"
      accessibilityState={{ selected: active(href) }}
      onPress={() => router.push(href as never)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 12,
        height: 40,
        borderRadius: 10,
        backgroundColor: active(href) ? C.surface : 'transparent',
      }}>
      <Feather name={icon} size={16} color={active(href) ? C.ember : C.soft} />
      <Text style={{ fontFamily: active(href) ? F.bold : F.semi, fontSize: 14, color: active(href) ? C.text : C.soft }}>{label}</Text>
    </Pressable>
  ));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.ink }} edges={['top']}>
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide ? (
          <View style={{ width: 230, padding: 16, gap: 4, borderRightWidth: 1, borderRightColor: C.line }}>
            <View style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Logo />
              <Text style={{ fontFamily: F.heavy, fontSize: 11, letterSpacing: 1.2, color: C.ember, marginTop: 6 }}>STAFF DASHBOARD</Text>
            </View>
            {nav}
            <View style={{ flex: 1 }} />
            <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, paddingHorizontal: 12 }}>
              {profile.display_name} · {profile.role}
            </Text>
            {ADMIN_SITE ? null : (
              <Pressable accessibilityRole="button" onPress={() => router.replace('/home')} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.soft }}>Back to the app</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" onPress={() => signOut()} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.emberLight }}>Sign out</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: C.line }} contentContainerStyle={{ padding: 8, gap: 4 }}>
            {nav}
            <Pressable accessibilityRole="button" onPress={() => signOut()} style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}>
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.emberLight }}>Sign out</Text>
            </Pressable>
          </ScrollView>
        )}
        <View style={{ flex: 1 }}>
          <Slot />
        </View>
      </View>
    </SafeAreaView>
  );
}
