import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Text, View } from 'react-native';

import { colourFor } from '@/components/post-card';
import { Avatar, Button, Chip, Empty, ErrorText, Header, Screen, Small, timeAgo } from '@/components/ui';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Req = {
  id: string;
  display_name: string;
  age_range: string | null;
  city: string | null;
  note: string | null;
  created_at: string;
  photo_path: string | null;
};

export default function Requests() {
  const [tab, setTab] = useState<'received' | 'sent'>('received');
  const received = useLoad(async () => must(await supabase.rpc('my_incoming_requests')) as Req[], []);
  const sent = useLoad(async () => must(await supabase.rpc('my_sent_requests')) as Req[], []);
  const [err, setErr] = useState<string | null>(null);

  async function respond(id: string, accept: boolean) {
    setErr(null);
    const { data, error } = await supabase.rpc('respond_friend_request', { p_request: id, p_accept: accept });
    if (error) return setErr(friendlyError(error));
    received.setData((received.data ?? []).filter((r) => r.id !== id));
    if (accept && data) router.push({ pathname: '/chat/[id]', params: { id: data as string } });
  }

  async function withdraw(id: string) {
    setErr(null);
    const { error } = await supabase.rpc('withdraw_friend_request', { p_request: id });
    if (error) return setErr(friendlyError(error));
    sent.setData((sent.data ?? []).filter((r) => r.id !== id));
  }

  const list = tab === 'received' ? received : sent;

  return (
    <Screen scroll={false} padded={false}>
      <Header title="Friendship requests" tone={C.friendship} />
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingTop: 4 }}>
        <Chip label={`Received · ${received.data?.length ?? 0}`} selected={tab === 'received'} onPress={() => setTab('received')} color={C.friendship} />
        <Chip label={`Sent · ${sent.data?.length ?? 0}`} selected={tab === 'sent'} onPress={() => setTab('sent')} color={C.friendship} />
      </View>
      <FlatList
        data={list.data ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 20, gap: 10 }}
        ListHeaderComponent={<ErrorText>{err ?? list.error}</ErrorText>}
        renderItem={({ item: r }) => (
          <View style={{ padding: 16, borderRadius: 20, backgroundColor: C.surface, gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Avatar name={r.display_name} color={colourFor(r.display_name)} photo={r.photo_path} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.text }}>{r.display_name}</Text>
                <Small>{[r.age_range, r.city, timeAgo(r.created_at)].filter(Boolean).join(' · ')}</Small>
              </View>
            </View>
            {r.note ? <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.softer }}>“{r.note}”</Text> : null}
            {tab === 'received' ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Not now" kind="secondary" style={{ flex: 1, height: 46 }} onPress={() => respond(r.id, false)} />
                <Button label="Accept" color={C.friendship} style={{ flex: 1, height: 46 }} onPress={() => respond(r.id, true)} />
              </View>
            ) : (
              <Button label="Withdraw request" kind="secondary" style={{ height: 46 }} onPress={() => withdraw(r.id)} />
            )}
          </View>
        )}
        ListEmptyComponent={
          list.loaded ? (
            <Empty icon="user-plus" title={tab === 'received' ? 'No requests right now' : 'No requests waiting'} body={tab === 'sent' ? 'Requests you send show here until they’re answered.' : undefined} />
          ) : undefined
        }
      />
    </Screen>
  );
}
