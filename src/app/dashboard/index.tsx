// Overview: pilot metrics (US-M20-01). Counts only; no message text, notes, stages or names.
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { DashPage, Section, Stat } from '@/components/dash';
import { Button, ErrorText, Loading } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Metrics = {
  members: number;
  signups_7d: number;
  signups_30d: number;
  onboarded: number;
  onboarding_rate: number | null;
  weekly_actives: number;
  friend_requests: number;
  friend_acceptance_rate: number | null;
  matches: number;
  matches_7d: number;
  retention_30d_cohort: number;
  retention_30d_rate: number | null;
  open_reports: number;
  waiting_posts: number;
  open_appeals: number;
  open_support: number;
  paused: number;
  suspended: number;
  as_of: string;
};

const pct = (n: number | null) => (n === null ? null : `${n}%`);

export default function Overview() {
  const m = useLoad(async () => must(await supabase.rpc('admin_metrics')) as Metrics, []);
  const h = useLoad(async () => must(await supabase.rpc('admin_error_counts')) as { errors_24h: number; people_24h: number }, []);
  if (!m.loaded) return <Loading />;
  const d = m.data;
  const queue = d ? d.open_reports + d.waiting_posts + d.open_appeals + d.open_support : 0;
  return (
    <DashPage
      title="Overview"
      sub={d ? `Pilot numbers as of ${new Date(d.as_of).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}. Counts only, never content.` : undefined}
      refreshing={m.refreshing}
      onRefresh={() => { m.refresh(); h.refresh(); }}
      right={<Button label="Refresh" kind="secondary" style={{ height: 40, paddingHorizontal: 16 }} onPress={() => { m.refresh(); h.refresh(); }} />}>
      <ErrorText>{m.error}</ErrorText>
      {d ? (
        <>
          {queue > 0 ? (
            <View style={{ padding: 16, borderRadius: 16, borderWidth: 1, borderColor: C.ember, flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Text style={{ flex: 1, minWidth: 220, fontFamily: F.bold, fontSize: 15, color: C.text }}>
                {queue} {queue === 1 ? 'item needs' : 'items need'} attention: {d.open_reports} reports · {d.waiting_posts} posts · {d.open_appeals} appeals ·{' '}
                {d.open_support} support
              </Text>
              <Button label="Open moderation" style={{ height: 40, paddingHorizontal: 16 }} onPress={() => router.push('/dashboard/moderation')} />
            </View>
          ) : null}
          <Section title="Growth">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <Stat label="Members" value={d.members} />
              <Stat label="New this week" value={d.signups_7d} hint={`${d.signups_30d} in the last 30 days`} />
              <Stat label="Finished onboarding" value={pct(d.onboarding_rate)} hint={`${d.onboarded} of ${d.members}`} />
            </View>
          </Section>
          <Section title="Engagement">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <Stat label="Weekly actives" value={d.weekly_actives} hint="Opened the app in the last 7 days" />
              <Stat label="30-day retention" value={pct(d.retention_30d_rate)} hint={d.retention_30d_cohort ? `Of ${d.retention_30d_cohort} who joined 30–60 days ago` : 'Not enough members yet'} />
              <Stat label="Friend requests accepted" value={pct(d.friend_acceptance_rate)} hint={`${d.friend_requests} requests sent`} />
              <Stat label="Matches" value={d.matches} hint={`${d.matches_7d} this week`} />
            </View>
          </Section>
          <Section title="Safety">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <Stat label="Open reports" value={d.open_reports} tone={d.open_reports ? C.emberLight : C.text} />
              <Stat label="Posts waiting" value={d.waiting_posts} />
              <Stat label="Open appeals" value={d.open_appeals} />
              <Stat label="Suspended" value={d.suspended} hint={`${d.paused} paused by themselves`} />
            </View>
          </Section>
          <Section title="App health">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <Stat
                label="App errors, last 24 hours"
                value={h.data ? h.data.errors_24h : null}
                tone={h.data?.errors_24h ? C.emberLight : C.text}
                hint={h.data ? `${h.data.people_24h} ${h.data.people_24h === 1 ? 'person' : 'people'} affected` : undefined}
              />
              <Button label="Open Health" kind="secondary" style={{ height: 40, paddingHorizontal: 16 }} onPress={() => router.push('/dashboard/health')} />
            </View>
          </Section>
        </>
      ) : null}
    </DashPage>
  );
}
