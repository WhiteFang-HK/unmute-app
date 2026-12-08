import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Chip, Empty, ErrorText, Field, Header, Screen, Small, Toggle, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadGroups } from '@/lib/data';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import type { FeedPost } from '@/components/post-card';
import { C, F } from '@/theme';

export default function Compose() {
  const params = useLocalSearchParams<{ group?: string; text?: string; edit?: string }>();
  const editing = typeof params.edit === 'string' ? params.edit : null;
  const { session } = useAuth();
  const [group, setGroup] = useState<string | undefined>(params.group);
  const [body, setBody] = useState(typeof params.text === 'string' ? params.text.slice(0, 1500) : '');
  const [anon, setAnon] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const groups = useLoad(async () => (await loadGroups(session!.user.id)).filter((g) => g.my_status === 'approved'), []);
  // Editing (US-M08-02): load the post once, then only its text can change.
  const loadedEdit = useRef(false);
  const original = useLoad(async () => {
    if (!editing) return null;
    const rows = must(await supabase.rpc('feed', { p_post: editing, p_limit: 1 })) as FeedPost[];
    const p = rows[0] ?? null;
    if (p && !loadedEdit.current) {
      loadedEdit.current = true;
      setBody(p.body);
    }
    return p;
  }, [editing]);

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('edit_post', { p_post: editing, p_body: body.trim() });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    goBack('/community');
  }

  async function post() {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase
      .from('posts')
      .insert({ group_id: group, body: body.trim(), is_anonymous: anon })
      .select('review_state')
      .single();
    setBusy(false);
    if (error) return setErr(error.message.includes('row-level') ? 'Your account is limited right now, so you can\'t post.' : friendlyError(error));
    if (data?.review_state === 'pending') {
      setPending(true);
      return;
    }
    goBack('/community');
  }

  const joined = groups.data ?? [];
  if (editing) {
    const p = original.data;
    return (
      <Screen footer={<Button label="Save changes" color={C.community} onPress={saveEdit} loading={busy} disabled={!p?.can_edit || body.trim().length < 2} />}>
        <Header icon="close" title="Edit post" />
        {original.loaded && !p ? <Empty icon="eye-off" title="This post isn't available" /> : null}
        {p ? (
          <View style={{ gap: 14, marginTop: 8 }}>
            <Small>
              In {p.group_name}
              {p.is_anonymous ? ' · posted anonymously' : ''}. Posts can be edited for 15 minutes and are marked “edited”.
            </Small>
            <Field
              label="Your post"
              value={body}
              onChangeText={setBody}
              multiline
              maxLength={1500}
              hint={`${body.length}/1500`}
            />
            {!p.can_edit ? <ErrorText>The 15 minutes for editing this post have passed.</ErrorText> : null}
            <ErrorText>{err ?? original.error}</ErrorText>
          </View>
        ) : null}
      </Screen>
    );
  }
  if (pending)
    return (
      <Screen footer={<Button label="Done" color={C.community} onPress={() => goBack('/community')} />}>
        <Header icon="close" />
        <Text style={{ fontFamily: F.display, fontSize: 30, lineHeight: 34, color: C.text, marginTop: 24 }}>Thanks for sharing.</Text>
        <Small style={{ marginTop: 12, fontSize: 15, lineHeight: 22 }}>
          New members&apos; first posts get a quick look from our team before others see them. It usually takes a few hours.
          You can see it in the group, marked “Waiting for review”.
        </Small>
      </Screen>
    );
  return (
    <Screen footer={<Button label="Post" color={C.community} onPress={post} loading={busy} disabled={!group || body.trim().length < 2} />}>
      <Header icon="close" title="New post" />
      {groups.data && joined.length === 0 ? (
        <Empty icon="users" title="Join a group first" body="Posts live inside groups. Pick one from Community › Groups." />
      ) : (
        <View style={{ gap: 18, marginTop: 8 }}>
          <View style={{ gap: 8 }}>
            <Text style={s.label}>Post in</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {joined.map((g) => (
                <Chip key={g.id} label={g.name} selected={group === g.id} onPress={() => setGroup(g.id)} color={C.community} />
              ))}
            </View>
          </View>
          <Field
            label="What's on your mind?"
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={1500}
            placeholder="Share an experience, ask a question, mark a small win…"
            hint={`${body.length}/1500 · No legal documents, case details or children's names.`}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: C.surface }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>Post anonymously</Text>
              <Small>Members won&apos;t see your name. Moderators still can, to keep everyone safe.</Small>
            </View>
            <Toggle value={anon} onChange={setAnon} color={C.community} label="Post anonymously" />
          </View>
          <ErrorText>{err ?? groups.error}</ErrorText>
        </View>
      )}
    </Screen>
  );
}
