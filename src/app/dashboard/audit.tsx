// Audit log (US-M18-01): every staff and moderator action, newest first.
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Cell, DashPage, Row, tableBox } from '@/components/dash';
import { Button, Empty, ErrorText, Small } from '@/components/ui';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Entry = { id: number; created_at: string; actor_name: string; action: string; target: string | null; reason: string | null };

const PAGE = 100;

/** Plain-words version of an action code. */
function describe(a: string) {
  const [area, ...rest] = a.split(':');
  const what = rest.join(':');
  const map: Record<string, string> = {
    member_status: `Set member status to ${what}`,
    role: `Changed role ${what.replace('->', ' → ')}`,
    professional: what === 'add' ? 'Added a professional' : 'Edited a professional',
    group_mod: `Group moderation: ${what.replace(/:/g, ' ')}`,
    group_join: `Group join ${what}`,
    report: `Report ${what}`,
    support: 'Closed a support request',
    account: what === 'pause' ? 'Member paused their account' : 'Member resumed their account',
  };
  return map[area] ?? a;
}

export default function Audit() {
  const [older, setOlder] = useState<Entry[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [more, setMore] = useState(true);
  const first = useLoad(async () => {
    setOlder([]);
    setMore(true);
    return must(await supabase.rpc('admin_audit_log', { p_limit: PAGE })) as Entry[];
  }, []);
  const rows = [...(first.data ?? []), ...older];

  async function loadOlder() {
    const last = rows[rows.length - 1];
    if (!last) return;
    const { data, error } = await supabase.rpc('admin_audit_log', { p_limit: PAGE, p_before: last.id });
    if (error) return setErr(friendlyError(error));
    const next = (data ?? []) as Entry[];
    setOlder((cur) => [...cur, ...next]);
    if (next.length < PAGE) setMore(false);
  }

  return (
    <DashPage title="Audit log" sub="Who did what and why. Entries cannot be edited or deleted from the app." refreshing={first.refreshing} onRefresh={first.refresh}>
      <ErrorText>{err ?? first.error}</ErrorText>
      <View style={tableBox}>
        {rows.map((e, i) => (
          <Row key={e.id} last={i === rows.length - 1}>
            <Cell w={170}>
              <Small style={{ fontSize: 12 }}>{new Date(e.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</Small>
            </Cell>
            <Cell w={160}>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{e.actor_name}</Text>
            </Cell>
            <Cell grow>
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.softer }}>{describe(e.action)}</Text>
              {e.reason ? <Small style={{ fontSize: 12 }}>Reason: {e.reason}</Small> : null}
            </Cell>
          </Row>
        ))}
        {first.loaded && rows.length === 0 ? <Empty icon="list" title="Nothing recorded yet" /> : null}
      </View>
      {first.loaded && rows.length >= PAGE && more ? (
        <Button label="Load older entries" kind="secondary" style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 16 }} onPress={loadOlder} />
      ) : null}
    </DashPage>
  );
}
