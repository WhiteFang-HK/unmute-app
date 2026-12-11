// Weekly Plot Twist card for Home (US-M05-02).
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Card, Small } from '@/components/ui';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Twist = { id: string; title: string; body: string | null; week_start: string; done_by_me: boolean; done_count: number };

export function PlotTwistCard() {
  const twist = useLoad(async () => ((must(await supabase.rpc('current_plot_twist')) as Twist[]) ?? [])[0] ?? null, []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = twist.data;
  if (!t) return null;

  async function toggle() {
    if (!t) return;
    setBusy(true);
    setErr(null);
    const next = !t.done_by_me;
    // show it straight away; the server confirms
    twist.setData({ ...t, done_by_me: next, done_count: Math.max(0, t.done_count + (next ? 1 : -1)) });
    const { error } = await supabase.rpc('set_plot_twist_done', { p_done: next });
    setBusy(false);
    if (error) {
      setErr(friendlyError(error));
      twist.reload();
    }
  }

  const others = t.done_count - (t.done_by_me ? 1 : 0);
  const countLine =
    t.done_count === 0
      ? 'Be the first this week.'
      : t.done_by_me
        ? others === 0
          ? 'You did it. Nice.'
          : `You and ${others} ${others === 1 ? 'other member' : 'other members'} did it.`
        : `${t.done_count} ${t.done_count === 1 ? 'member has' : 'members have'} done it.`;

  return (
    <Card style={{ marginTop: 12, borderWidth: 1, borderColor: t.done_by_me ? C.ember : C.line, gap: 10 }}>
      <Text style={{ fontFamily: F.heavy, fontSize: 12, letterSpacing: 1.2, color: C.ember }}>PLOT TWIST · THIS WEEK</Text>
      <Text style={{ fontFamily: F.display, fontSize: 21, lineHeight: 25, color: C.text }}>{t.title}</Text>
      {t.body ? <Small style={{ fontSize: 14, lineHeight: 20 }}>{t.body}</Small> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 2 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ checked: t.done_by_me, busy }}
          accessibilityLabel={t.done_by_me ? 'Done. Tap to undo' : 'I did it'}
          onPress={toggle}
          disabled={busy}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            minHeight: 38,
            paddingHorizontal: 14,
            borderRadius: 19,
            backgroundColor: t.done_by_me ? C.ember : 'transparent',
            borderWidth: 1,
            borderColor: C.ember,
          }}>
          <Feather name={t.done_by_me ? 'check' : 'circle'} size={15} color={t.done_by_me ? C.ink : C.ember} />
          <Text style={{ fontFamily: F.bold, fontSize: 13, color: t.done_by_me ? C.ink : C.ember }}>{t.done_by_me ? 'Done' : 'I did it'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/compose', params: { text: `Plot Twist this week: ${t.title}\n\n` } })}
          hitSlop={6}>
          <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.soft }}>Share in a group</Text>
        </Pressable>
      </View>
      <Small style={{ fontSize: 12 }}>{countLine}</Small>
      {err ? <Small style={{ color: C.emberLight }}>{err}</Small> : null}
    </Card>
  );
}
