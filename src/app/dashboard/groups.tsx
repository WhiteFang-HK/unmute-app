// Groups (US-M18-01): health of every group, with a way into its moderation queue.
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Cell, DashPage, Pill, Row, tableBox } from '@/components/dash';
import { Button, Empty, ErrorText, Small } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Group = {
  id: string;
  name: string;
  access: 'open' | 'restricted';
  members: number;
  pending_joins: number;
  moderators: number;
  posts_7d: number;
  waiting_posts: number;
  open_reports: number;
};

export default function Groups() {
  const groups = useLoad(async () => must(await supabase.rpc('admin_groups')) as Group[], []);
  return (
    <DashPage title="Groups" sub="Members, activity and open work in each group." refreshing={groups.refreshing} onRefresh={groups.refresh}>
      <ErrorText>{groups.error}</ErrorText>
      <View style={tableBox}>
        {(groups.data ?? []).map((g, i, all) => {
          const work = g.pending_joins + g.waiting_posts + g.open_reports;
          return (
            <Row key={g.id} last={i === all.length - 1}>
              <Cell grow>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{g.name}</Text>
                <Small style={{ fontSize: 12 }}>
                  {g.members} members · {g.posts_7d} posts this week · {g.moderators} {g.moderators === 1 ? 'moderator' : 'moderators'}
                </Small>
              </Cell>
              <Cell w={120}>
                <Pill label={g.access === 'open' ? 'OPEN' : 'MEMBERS-ONLY'} tone={g.access === 'open' ? C.friendship : C.community} />
              </Cell>
              <Cell w={220}>
                <Text style={{ fontFamily: F.semi, fontSize: 13, color: work ? C.emberLight : C.muted }}>
                  {work ? `${g.pending_joins} joins · ${g.waiting_posts} posts · ${g.open_reports} reports` : 'Nothing waiting'}
                </Text>
              </Cell>
              <Cell w={120}>
                <Button
                  label="Moderate"
                  kind="secondary"
                  style={{ height: 36, paddingHorizontal: 12 }}
                  onPress={() => router.push({ pathname: '/group-moderate/[id]', params: { id: g.id } })}
                />
              </Cell>
            </Row>
          );
        })}
        {groups.loaded && !groups.data?.length ? <Empty icon="grid" title="No groups yet" /> : null}
      </View>
    </DashPage>
  );
}
