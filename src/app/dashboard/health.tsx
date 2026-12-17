// Health (US-OPS-03): app errors reported in the last 24 hours or 7 days, grouped by message.
// Reports carry no member content; emails, long numbers and ids are removed before saving.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Cell, DashPage, Pill, Row, Section, Stat, tableBox } from '@/components/dash';
import { Button, Chip, ErrorText, Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { removeOrphanPhotos } from '@/lib/photos';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Group = {
  message: string;
  reports: number;
  people: number;
  fatal: number;
  last_seen: string;
  platforms: string[];
  screens: string[];
  sample_stack: string | null;
};
type Retention = { last_run: string | null; last_trigger: string | null; removed: Record<string, number> | null; runs_30d: number; scheduled: boolean };
const LABELS: Record<string, string> = {
  notifications_read: 'read notifications',
  notifications_unread: 'unread notifications',
  push_tokens: 'old phone tokens',
  crash_reports: 'crash reports',
  mood_checkins: 'mood check-ins',
  support_requests: 'support requests',
  appeals: 'appeals',
  report_details_cleared: 'report details cleared',
  reports: 'reports',
  care_enquiries: 'CARE enquiries',
  privacy_requests: 'privacy requests',
  audit_log: 'audit entries',
};
type Counts = { errors_24h: number; people_24h: number; errors_7d: number };

const when = (t: string) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export default function Health() {
  const [days, setDays] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const counts = useLoad(async () => must(await supabase.rpc('admin_error_counts')) as Counts, []);
  const list = useLoad(async () => (must(await supabase.rpc('admin_errors', { p_days: days })) ?? []) as Group[], [days]);
  // US-PRIV-03: photo files left behind by deleted accounts.
  const orphans = useLoad(async () => (must(await supabase.rpc('admin_orphan_photos')) ?? []) as { path: string; uploaded_at: string }[], []);
  // US-PRIV-04: the daily clean-up.
  const { profile } = useAuth();
  const retention = useLoad(async () => must(await supabase.rpc('admin_retention_status')) as Retention, []);
  const [running, setRunning] = useState(false);
  const [runErr, setRunErr] = useState<string | null>(null);
  async function runNow() {
    setRunning(true);
    setRunErr(null);
    const { error } = await supabase.rpc('admin_run_retention');
    if (error) setRunErr(friendlyError(error));
    setRunning(false);
    retention.refresh();
  }
  const [cleaning, setCleaning] = useState(false);
  const [cleanErr, setCleanErr] = useState<string | null>(null);
  const refresh = () => {
    counts.refresh();
    list.refresh();
    orphans.refresh();
    retention.refresh();
  };
  async function cleanOrphans() {
    setCleaning(true);
    setCleanErr(null);
    try {
      await removeOrphanPhotos((orphans.data ?? []).map((o) => o.path));
    } catch (e) {
      setCleanErr(friendlyError(e));
    }
    setCleaning(false);
    orphans.refresh();
  }

  if (!counts.loaded) return <Loading />;
  const c = counts.data;
  return (
    <DashPage
      title="Health"
      sub="Errors the app reported. Only the error text, screen and device type are kept, for 30 days."
      refreshing={list.refreshing}
      onRefresh={refresh}
      right={<Button label="Refresh" kind="secondary" style={{ height: 40, paddingHorizontal: 16 }} onPress={refresh} />}>
      <ErrorText>{counts.error ?? list.error}</ErrorText>
      {c ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Stat label="Errors, last 24 hours" value={c.errors_24h} tone={c.errors_24h ? C.emberLight : C.text} hint={`${c.people_24h} ${c.people_24h === 1 ? 'person' : 'people'} affected`} />
          <Stat label="Errors, last 7 days" value={c.errors_7d} />
        </View>
      ) : null}
      <Section title="Daily clean-up">
        {!retention.loaded ? (
          <Loading />
        ) : retention.error ? (
          <ErrorText>{retention.error}</ErrorText>
        ) : (
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: F.body, fontSize: 14, color: C.text }}>
              {retention.data?.scheduled ? 'Runs every day at 03:15 India time.' : 'Not scheduled on this server.'}{' '}
              {retention.data?.last_run
                ? `Last run ${when(retention.data.last_run)}${retention.data.last_trigger === 'staff' ? ' (by staff)' : ''}.`
                : 'It has not run yet.'}
            </Text>
            {retention.data?.removed ? (
              <Text style={{ fontFamily: F.body, fontSize: 13, color: C.soft }}>
                {Object.entries(retention.data.removed).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${LABELS[k] ?? k}`).join(' · ') || 'Nothing was due for deletion.'}
              </Text>
            ) : null}
            {profile?.role === 'admin' ? (
              <Button label="Run now" kind="secondary" onPress={runNow} loading={running} style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 16 }} />
            ) : null}
            <ErrorText>{runErr}</ErrorText>
          </View>
        )}
      </Section>
      <Section title="Photos left by deleted accounts">
        {!orphans.loaded ? (
          <Loading />
        ) : orphans.error ? (
          <ErrorText>{orphans.error}</ErrorText>
        ) : !orphans.data?.length ? (
          <Text style={{ fontFamily: F.body, fontSize: 14, color: C.soft }}>None. Every photo belongs to a current account.</Text>
        ) : (
          <View style={{ gap: 10 }}>
            <Text style={{ fontFamily: F.body, fontSize: 14, color: C.text }}>
              {orphans.data.length} {orphans.data.length === 1 ? 'photo file is' : 'photo files are'} still stored for accounts that no longer exist. Remove
              {orphans.data.length === 1 ? ' it' : ' them'} to finish those deletions.
            </Text>
            <Button label={`Remove ${orphans.data.length === 1 ? 'it' : `all ${orphans.data.length}`}`} onPress={cleanOrphans} loading={cleaning} style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 16 }} />
            <ErrorText>{cleanErr}</ErrorText>
          </View>
        )}
      </Section>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Last 24 hours" selected={days === 1} onPress={() => setDays(1)} />
        <Chip label="Last 7 days" selected={days === 7} onPress={() => setDays(7)} />
      </View>
      <Section title={`Grouped errors (${list.data?.length ?? 0})`}>
        {!list.loaded ? (
          <Loading />
        ) : !list.data?.length ? (
          <Text style={{ fontFamily: F.body, fontSize: 14, color: C.soft }}>No errors reported. All quiet.</Text>
        ) : (
          <View style={tableBox}>
            {list.data.map((g, i) => (
              <Pressable
                key={g.message}
                accessibilityRole="button"
                accessibilityLabel={`${g.message}. ${g.reports} reports. Show details`}
                accessibilityState={{ expanded: open === g.message }}
                onPress={() => setOpen(open === g.message ? null : g.message)}>
                <Row last={i === list.data!.length - 1}>
                  <Cell grow>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }} numberOfLines={open === g.message ? undefined : 2}>
                      {g.message}
                    </Text>
                    <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, marginTop: 2 }}>
                      Last seen {when(g.last_seen)} · {g.screens.join(', ') || 'screen unknown'}
                    </Text>
                    {open === g.message && g.sample_stack ? (
                      <Text selectable style={{ fontFamily: F.regular, fontSize: 12, color: C.soft, marginTop: 8 }}>
                        {g.sample_stack}
                      </Text>
                    ) : null}
                  </Cell>
                  <Cell w={170}>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>
                      {g.reports} {g.reports === 1 ? 'report' : 'reports'}
                    </Text>
                    <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>
                      {g.people} {g.people === 1 ? 'person' : 'people'}
                    </Text>
                  </Cell>
                  <Cell w={170}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {g.fatal ? <Pill label="CRASH" tone={C.emberLight} /> : null}
                      {g.platforms.map((p) => (
                        <Pill key={p} label={p.toUpperCase()} />
                      ))}
                    </View>
                  </Cell>
                </Row>
              </Pressable>
            ))}
          </View>
        )}
      </Section>
    </DashPage>
  );
}
