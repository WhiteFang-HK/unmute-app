import { Feather } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';

import type { IconName } from '@/components/ui';
import { ADMIN_SITE } from '@/lib/site';
import { C, F } from '@/theme';

const TABS: [string, string, IconName][] = [
  ['home', 'Home', 'home'],
  ['community', 'Community', 'users'],
  ['connect', 'Connect', 'heart'],
  ['inbox', 'Inbox', 'message-circle'],
  ['profile', 'Profile', 'user'],
];

export default function TabLayout() {
  if (ADMIN_SITE) return <Redirect href="/dashboard" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.text,
        tabBarInactiveTintColor: '#6E6962',
        tabBarStyle: { backgroundColor: '#141215', borderTopColor: C.line },
        tabBarLabelStyle: { fontFamily: F.bold, fontSize: 11 },
        sceneStyle: { backgroundColor: C.ink },
      }}>
      {TABS.map(([name, title, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{ title, tabBarIcon: ({ color, size }) => <Feather name={icon} color={color as string} size={size - 2} /> }}
        />
      ))}
    </Tabs>
  );
}
