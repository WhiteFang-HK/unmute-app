import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { colourFor } from '@/components/post-card';
import { Avatar, Empty, ErrorText, Header, Screen, Small, confirmAction } from '@/components/ui';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Friend = {
  friend_id: string;
  display_name: string;
  age_range: string | null;
  city: string | null;
  photo_path: string | null;
  conversation_id: string | null;
};

export default function Friends() {
  const list = useLoad(async () => must(await supabase.rpc('my_friends')) as Friend[], []);
  const [err, setErr] = useState<string | null>(null);

  function disconnect(f: Friend) {
    confirmAction(
      `Disconnect from ${f.display_name}?`,
      "Your chat closes for both of you and you won't appear in each other's suggestions. They won't be told.",
      'Disconnect',
      async () => {
        setErr(null);
        const { error } = await supabase.rpc('disconnect_friend', { p_friend: f.friend_id });
        if (error) return setErr(friendlyError(error));
        list.setData((list.data ?? []).filter((x) => x.friend_id !== f.friend_id));
      },
    );
  }

  return (
    <Screen scroll={false} padded={false}>
      <Header title="My friends" tone={C.friendship} />
      <FlatList
        data={list.data ?? []}
        keyExtractor={(f) => f.friend_id}
        contentContainerStyle={{ padding: 20, gap: 10 }}
        ListHeaderComponent={<ErrorText>{err ?? list.error}</ErrorText>}
        renderItem={({ item: f }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: C.surface }}>
            <Avatar name={f.display_name} color={colourFor(f.display_name)} photo={f.photo_path} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.text }}>{f.display_name}</Text>
              <Small>{[f.age_range, f.city].filter(Boolean).join(' · ') || 'Friend'}</Small>
            </View>
            {f.conversation_id ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Chat with ${f.display_name}`}
                hitSlop={8}
                onPress={() => router.push({ pathname: '/chat/[id]', params: { id: f.conversation_id! } })}
                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.friendship, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="message-circle" size={18} color={C.ink} />
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`Disconnect from ${f.display_name}`} hitSlop={8} onPress={() => disconnect(f)}>
              <Feather name="user-x" size={18} color={C.muted} />
            </Pressable>
          </View>
        )}
        ListEmptyComponent={
          list.loaded ? <Empty icon="users" title="No friends yet" body="When someone accepts your request, or you accept theirs, they'll appear here." /> : undefined
        }
      />
    </Screen>
  );
}
