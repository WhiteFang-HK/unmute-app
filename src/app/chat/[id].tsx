import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, FlatList, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { Empty, ErrorText, Header, Loading, Screen, confirmAction, s, timeAgo, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { Convo } from '@/lib/data';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Msg = { id: string; sender_id: string; body: string; created_at: string; sender?: { display_name: string } | null };

// Reading the chat counts as seeing its notifications (bell shouldn't count them).
function clearChatNotices(id: string) {
  supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('kind', 'message')
    .eq('link', `/chat/${id}`)
    .is('read_at', null)
    .then(() => {});
}

const KIND_COLOUR = { group: C.community, friend: C.friendship, dating: C.dating, pro: C.care };

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const uid = session!.user.id;
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const listRef = useRef<FlatList<Msg>>(null);
  const [menu, setMenu] = useState<[string, () => void][] | null>(null);

  const convo = useLoad(async () => (must(await supabase.rpc('my_conversations')) as Convo[]).find((c) => c.id === id) ?? null, [id]);

  useEffect(() => {
    let alive = true;
    supabase
      .from('messages')
      .select('id, sender_id, body, created_at, sender:profiles(display_name)')
      .eq('conversation_id', id)
      .order('created_at')
      .limit(200)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setErr(friendlyError(error));
        setMsgs((data as unknown as Msg[]) ?? []);
      });
    supabase.rpc('mark_read', { p_conversation: id });
    clearChatNotices(id);

    // Live updates: new messages appear without refreshing.
    const channel = supabase
      .channel(`chat:${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, (payload) => {
        const m = payload.new as Msg;
        setMsgs((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur));
        supabase.rpc('mark_read', { p_conversation: id });
        clearChatNotices(id);
      })
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [id]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setText('');
    setErr(null);
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: id, body })
      .select('id, sender_id, body, created_at')
      .single();
    if (error) {
      setText(body);
      return setErr(error.message.includes('row-level') ? "This chat is closed, so you can't send messages." : friendlyError(error));
    }
    setMsgs((cur) => (cur && !cur.some((x) => x.id === data.id) ? [...cur, data as Msg] : cur));
  }

  const c = convo.data;
  const oneToOne = c && c.kind !== 'group' && c.other_id;

  async function toggleMute() {
    if (!c) return;
    setErr(null);
    const { error } = await supabase.rpc('set_chat_muted', { p_conversation: id, p_muted: !c.muted });
    if (error) return setErr(friendlyError(error));
    convo.reload();
  }

  // Press and hold someone else's message to report just that message (US-M13-02).
  function messageMenu(m: Msg) {
    if (m.sender_id === uid) return;
    const run = () => router.push({ pathname: '/report', params: { message: m.id, user: m.sender_id, name: m.sender?.display_name ?? c?.title ?? '' } });
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: ['Report this message', 'Cancel'], cancelButtonIndex: 1, destructiveButtonIndex: 0 }, (i) => {
        if (i === 0) run();
      });
    } else {
      setMenu([['Report this message', run]]);
    }
  }

  function openMenu() {
    if (!c || !c.other_id) return;
    const other = c.other_id;
    const actions: [string, () => void][] = [[c.muted ? 'Unmute notifications' : 'Mute notifications', toggleMute]];
    if (c.kind === 'dating') {
      actions.push([
        'Unmatch',
        () =>
          confirmAction(`Unmatch ${c.title}?`, "This chat closes for both of you and they won't appear in Dating again.", 'Unmatch', async () => {
            const { data: m } = await supabase.rpc('match_for_conversation', { p_conversation: id });
            if (m) await supabase.rpc('unmatch', { p_match: m });
            goBack('/inbox');
          }),
      ]);
    }
    if (c.kind === 'friend') {
      actions.push([
        'Disconnect',
        () =>
          confirmAction(
            `Disconnect from ${c.title}?`,
            "Your chat closes for both of you and you won't appear in each other's suggestions. They won't be told.",
            'Disconnect',
            async () => {
              await supabase.rpc('disconnect_friend', { p_friend: other });
              goBack('/inbox');
            },
          ),
      ]);
    }
    actions.push(
      ['Report', () => router.push({ pathname: '/report', params: { user: other, name: c.title } })],
      [
        'Block',
        () =>
          confirmAction(`Block ${c.title}?`, "They won't be able to see you or message you. They won't be told.", 'Block', async () => {
            await supabase.rpc('block_user', { p_target: other });
            goBack('/inbox');
          }),
      ],
    );
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...actions.map((a) => a[0]), 'Cancel'], cancelButtonIndex: actions.length, destructiveButtonIndex: actions.length - 1 },
        (i) => actions[i]?.[1](),
      );
    } else {
      // Android alerts hold only 3 buttons and web alerts show none, so use our own sheet.
      setMenu(actions);
    }
  }

  if (!msgs || !convo.loaded) return <Loading />;

  const tone = c ? KIND_COLOUR[c.kind] : C.ember;

  return (
    <Screen
      scroll={false}
      padded={false}
      footer={
        <View style={{ gap: 6 }}>
          <ErrorText>{err}</ErrorText>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Message"
              placeholderTextColor="#958F88"
              accessibilityLabel="Message"
              multiline
              maxLength={2000}
              style={[s.input, { flex: 1, height: undefined, minHeight: 48, maxHeight: 120, paddingTop: 13 }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              onPress={send}
              disabled={!text.trim()}
              style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: text.trim() ? tone : C.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="send" size={18} color={text.trim() ? C.ink : C.muted} />
            </Pressable>
          </View>
        </View>
      }>
      <Header
        title={c?.title ?? 'Chat'}
        eyebrow={c ? { group: 'Group chat', friend: 'Friendship', dating: 'Dating match', pro: 'CARE' }[c.kind] + (c.muted ? ' · muted' : '') : undefined}
        tone={tone}
        right={
          oneToOne ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Safety options" onPress={openMenu} hitSlop={8}>
              <Feather name="shield" size={20} color={C.text} />
            </Pressable>
          ) : undefined
        }
      />
      <FlatList
        ref={listRef}
        data={msgs}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1 }}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListHeaderComponent={
          c?.kind === 'dating' || c?.kind === 'friend' ? (
            <Text style={[s.small, { textAlign: 'center', marginBottom: 8 }]}>
              Never share money, OTPs or ID. Tap the shield to mute, report or block. Press and hold a message to report it.
            </Text>
          ) : undefined
        }
        ListEmptyComponent={<Empty icon="message-circle" title="Say hello" body="Keep it kind. You can report or block any time." />}
        renderItem={({ item: m }) => {
          const mine = m.sender_id === uid;
          return (
            <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
              {!mine && c?.kind === 'group' && m.sender?.display_name ? (
                <Text style={{ fontFamily: F.bold, fontSize: 12, color: tone, marginBottom: 2, marginLeft: 4 }}>{m.sender.display_name}</Text>
              ) : null}
              <Pressable
                accessibilityRole="text"
                disabled={mine}
                onLongPress={() => messageMenu(m)}
                delayLongPress={350}
                accessibilityHint={mine ? undefined : 'Press and hold to report this message'}
                accessibilityActions={mine ? undefined : [{ name: 'report', label: 'Report this message' }]}
                onAccessibilityAction={(e) => e.nativeEvent.actionName === 'report' && messageMenu(m)}
                style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: mine ? tone : C.surface }}>
                <Text style={{ fontFamily: F.body, fontSize: 15, lineHeight: 21, color: mine ? C.ink : C.text }}>{m.body}</Text>
              </Pressable>
              <Text style={{ fontFamily: F.body, fontSize: 11, color: C.muted, marginTop: 2, alignSelf: mine ? 'flex-end' : 'flex-start', marginHorizontal: 4 }}>
                {timeAgo(m.created_at)}
              </Text>
            </View>
          );
        }}
      />
      <Modal visible={Boolean(menu)} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={() => setMenu(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' }}>
          <View style={{ margin: 12, borderRadius: 20, backgroundColor: C.surface, overflow: 'hidden' }}>
            {(menu ?? []).map(([label, run], i, all) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                onPress={() => {
                  setMenu(null);
                  run();
                }}
                style={{ paddingVertical: 16, alignItems: 'center', borderBottomWidth: i < all.length - 1 ? 1 : 0, borderBottomColor: C.line }}>
                <Text style={{ fontFamily: F.bold, fontSize: 16, color: i === all.length - 1 ? C.emberLight : C.text }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable accessibilityRole="button" onPress={() => setMenu(null)} style={{ marginHorizontal: 12, marginBottom: 24, paddingVertical: 16, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center' }}>
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.text }}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
