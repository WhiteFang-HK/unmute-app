// Moderation for one group (US-M07-03): joins, waiting posts, reports; staff also manage moderators.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, Chip, Empty, ErrorText, Header, Screen, Small, confirmAction, timeAgo } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Queue = {
  joins: { user_id: string; display_name: string; requested_at: string }[];
  posts: { id: string; body: string; is_anonymous: boolean; author_name: string | null; created_at: string }[];
  reports: {
    id: string;
    reason: string;
    details: string | null;
    post_id: string;
    post_body: string;
    post_state: string;
    serious: boolean;
    created_at: string;
  }[];
};
type Member = { user_id: string; display_name: string; role: 'member' | 'moderator' };

const REASON: Record<string, string> = {
  harassment: 'Harassment',
  money: 'Asking for money',
  sexual: 'Sexual content',
  fake: 'Fake profile',
  threats: 'Threats or violence',
  private_info: 'Sharing private info',
  underage: 'May be under 30',
  other: 'Other',
};

export default function GroupModerate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const staff = profile?.role === 'admin' || profile?.role === 'moderator';
  const [tab, setTab] = useState<'joins' | 'posts' | 'reports' | 'mods'>('reports');
  const [err, setErr] = useState<string | null>(null);

  const group = useLoad(async () => must(await supabase.from('groups').select('name').eq('id', id).single()) as { name: string }, [id]);
  const queue = useLoad(async () => must(await supabase.rpc('group_mod_queue', { p_group: id })) as Queue, [id]);
  const members = useLoad(async () => (staff ? (must(await supabase.rpc('admin_group_members', { p_group: id })) as Member[]) : []), [id, staff]);

  async function run(p: PromiseLike<{ error: unknown }>) {
    setErr(null);
    const { error } = await p;
    if (error) setErr(friendlyError(error as Error));
    queue.reload();
    members.reload();
  }

  const q = queue.data;
  const tabs: [typeof tab, string][] = [
    ['reports', `Reports · ${q?.reports.length ?? 0}`],
    ['posts', `Waiting posts · ${q?.posts.length ?? 0}`],
    ['joins', `Join requests · ${q?.joins.length ?? 0}`],
  ];
  if (staff) tabs.push(['mods', 'Moderators']);

  return (
    <Screen>
      <Header title={group.data?.name ?? 'Group'} eyebrow="Moderate" tone={C.community} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        {tabs.map(([k, label]) => (
          <Chip key={k} label={label} selected={tab === k} onPress={() => {
              setTab(k);
              queue.reload();
              members.reload();
            }}
            color={C.community} />
        ))}
      </View>
      <ErrorText>{err ?? queue.error ?? members.error}</ErrorText>

      <View style={{ gap: 10, marginTop: 12 }}>
        {tab === 'reports'
          ? (q?.reports ?? []).map((r) => (
              <Card key={r.id} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontFamily: F.heavy, fontSize: 12, letterSpacing: 1, color: r.serious ? C.emberLight : C.community }}>
                    {(REASON[r.reason] ?? r.reason).toUpperCase()}
                    {r.serious ? ' · STAFF WILL REVIEW' : ''}
                  </Text>
                  <Small>{timeAgo(r.created_at)}</Small>
                </View>
                <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.softer }} numberOfLines={5}>
                  “{r.post_body}”
                </Text>
                {r.details ? <Small>Reporter says: {r.details}</Small> : null}
                {r.post_state !== 'published' ? <Small>Post is {r.post_state}.</Small> : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {r.post_state === 'published' ? (
                    <Button
                      label="Hide post"
                      color={C.community}
                      style={{ flex: 1, height: 40 }}
                      onPress={() =>
                        confirmAction('Hide this post?', 'Members will no longer see it. This is recorded.', 'Hide', () =>
                          run(supabase.rpc('group_moderate_post', { p_post: r.post_id, p_state: 'hidden', p_reason: `Report: ${r.reason}` })),
                        )
                      }
                    />
                  ) : null}
                  {!r.serious ? (
                    <Button
                      label="Dismiss"
                      kind="secondary"
                      style={{ flex: 1, height: 40 }}
                      onPress={() => run(supabase.rpc('group_dismiss_report', { p_report: r.id, p_reason: 'No rule broken' }))}
                    />
                  ) : null}
                </View>
              </Card>
            ))
          : null}

        {tab === 'posts'
          ? (q?.posts ?? []).map((p) => (
              <Card key={p.id} style={{ gap: 8 }}>
                <Small>
                  {timeAgo(p.created_at)} · {p.is_anonymous ? (p.author_name ? `${p.author_name} (anonymous)` : 'Anonymous member') : p.author_name}
                </Small>
                <Text style={{ fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.text }}>{p.body}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    label="Remove"
                    kind="secondary"
                    style={{ flex: 1, height: 40 }}
                    onPress={() => run(supabase.rpc('group_moderate_post', { p_post: p.id, p_state: 'removed', p_reason: 'Not approved in review' }))}
                  />
                  <Button
                    label="Approve"
                    color={C.community}
                    style={{ flex: 1, height: 40 }}
                    onPress={() => run(supabase.rpc('group_moderate_post', { p_post: p.id, p_state: 'published', p_reason: 'Approved in review' }))}
                  />
                </View>
              </Card>
            ))
          : null}

        {tab === 'joins'
          ? (q?.joins ?? []).map((j) => (
              <Card key={j.user_id} style={{ gap: 8 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{j.display_name}</Text>
                <Small>Asked to join {timeAgo(j.requested_at)}</Small>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    label="Decline"
                    kind="secondary"
                    style={{ flex: 1, height: 40 }}
                    onPress={() => run(supabase.rpc('admin_review_group_member', { p_group: id, p_user: j.user_id, p_approve: false }))}
                  />
                  <Button
                    label="Approve"
                    color={C.community}
                    style={{ flex: 1, height: 40 }}
                    onPress={() => run(supabase.rpc('admin_review_group_member', { p_group: id, p_user: j.user_id, p_approve: true }))}
                  />
                </View>
              </Card>
            ))
          : null}

        {tab === 'mods'
          ? (members.data ?? []).map((m) => (
              <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: C.surface }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{m.display_name}</Text>
                  <Small>{m.role === 'moderator' ? 'Moderator of this group' : 'Member'}</Small>
                </View>
                <Button
                  label={m.role === 'moderator' ? 'Remove as moderator' : 'Make moderator'}
                  kind={m.role === 'moderator' ? 'secondary' : 'primary'}
                  color={C.community}
                  style={{ height: 38, paddingHorizontal: 12 }}
                  onPress={() =>
                    confirmAction(
                      m.role === 'moderator' ? `Remove ${m.display_name} as moderator?` : `Make ${m.display_name} a moderator?`,
                      'They can approve joins and posts, hide reported posts and dismiss minor reports in this group only. This is recorded.',
                      'Confirm',
                      () => run(supabase.rpc('admin_set_group_moderator', { p_group: id, p_user: m.user_id, p_on: m.role !== 'moderator' })),
                    )
                  }
                />
              </View>
            ))
          : null}

        {queue.loaded &&
        ((tab === 'reports' && !q?.reports.length) || (tab === 'posts' && !q?.posts.length) || (tab === 'joins' && !q?.joins.length)) ? (
          <Empty icon="check-circle" title="Nothing waiting" />
        ) : null}
        {tab === 'mods' && members.loaded && !members.data?.length ? <Empty icon="users" title="No members yet" /> : null}
      </View>
    </Screen>
  );
}
