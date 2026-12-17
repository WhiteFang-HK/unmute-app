// Privacy requests (US-PRIV-06): every request about personal data, from the app or by email,
// with a 30-day deadline. Staff answer here; the member is notified and reads the reply in the app.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DashPage, Pill, Section, Stat, tableBox } from '@/components/dash';
import { Button, Chip, ErrorText, Field, Loading } from '@/components/ui';
import { PRIVACY_EMAIL } from '@/lib/legal';
import { KINDS, kindLabel, STATUS, type RequestKind } from '@/lib/privacy-requests';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Req = {
  id: string;
  created_at: string;
  due_at: string;
  email: string;
  member_name: string | null;
  member_id: string | null;
  kind: string;
  channel: string;
  details: string | null;
  status: string;
  response_note: string | null;
  handled_by_name: string | null;
  closed_at: string | null;
  days_left: number;
};
type Counts = { open: number; due_7d: number; overdue: number };
const day = (t: string) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);

export default function PrivacyRequestsAdmin() {
  const [openOnly, setOpenOnly] = useState(true);
  const counts = useLoad(async () => must(await supabase.rpc('admin_privacy_request_counts')) as Counts, []);
  const list = useLoad(async () => (must(await supabase.rpc('admin_privacy_requests', { p_open_only: openOnly })) ?? []) as Req[], [openOnly]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const refresh = () => {
    counts.refresh();
    list.refresh();
  };

  if (!counts.loaded) return <Loading />;
  const c = counts.data;
  return (
    <DashPage
      title="Privacy requests"
      sub={`Requests to see, correct or delete data, objections, nominees and complaints. Answer each within 30 days. Requests by email go to ${PRIVACY_EMAIL}: log them here.`}
      refreshing={list.refreshing}
      onRefresh={refresh}
      right={<Button label={logging ? 'Close' : 'Log an email request'} kind="secondary" style={{ height: 40, paddingHorizontal: 16 }} onPress={() => setLogging(!logging)} />}>
      <ErrorText>{counts.error ?? list.error}</ErrorText>
      {c ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Stat label="Open" value={c.open} />
          <Stat label="Due within 7 days" value={c.due_7d} tone={c.due_7d ? C.community : C.text} />
          <Stat label="Overdue" value={c.overdue} tone={c.overdue ? C.emberLight : C.text} hint={c.overdue ? 'Answer these first' : 'Nothing overdue'} />
        </View>
      ) : null}
      {logging ? <LogForm onDone={() => { setLogging(false); refresh(); }} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Open" selected={openOnly} onPress={() => setOpenOnly(true)} />
        <Chip label="All" selected={!openOnly} onPress={() => setOpenOnly(false)} />
      </View>
      <Section title={`${openOnly ? 'Open requests' : 'All requests'} (${list.data?.length ?? 0})`}>
        {!list.loaded ? (
          <Loading />
        ) : !list.data?.length ? (
          <Text style={{ fontFamily: F.body, fontSize: 14, color: C.soft }}>{openOnly ? 'No open requests.' : 'No requests yet.'}</Text>
        ) : (
          <View style={tableBox}>
            {list.data.map((r, i) => (
              <ReqRow key={r.id} r={r} last={i === (list.data?.length ?? 0) - 1} open={expanded === r.id} onToggle={() => setExpanded(expanded === r.id ? null : r.id)} onSaved={refresh} />
            ))}
          </View>
        )}
      </Section>
    </DashPage>
  );
}

function Deadline({ r }: { r: Req }) {
  if (r.status === 'done' || r.status === 'refused') return <Pill label={STATUS[r.status]} tone={C.friendship} />;
  if (r.days_left < 0) return <Pill label={`OVERDUE ${-r.days_left}d`} tone={C.emberLight} />;
  if (r.days_left <= 7) return <Pill label={`${r.days_left}d left`} tone={C.community} />;
  return <Pill label={`${r.days_left}d left`} />;
}

function ReqRow({ r, last, open, onToggle, onSaved }: { r: Req; last: boolean; open: boolean; onToggle: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState(r.status);
  const [note, setNote] = useState(r.response_note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('admin_update_privacy_request', { p_id: r.id, p_status: status, p_note: note });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    onSaved();
  }
  return (
    <View style={{ borderBottomWidth: last ? 0 : 1, borderBottomColor: C.line }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${kindLabel(r.kind)} from ${r.member_name ?? r.email}, ${STATUS[r.status]}`}
        onPress={onToggle}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{kindLabel(r.kind)}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 12, color: C.soft }}>
            {r.member_name ? `${r.member_name} · ` : ''}
            {r.email} · {r.channel === 'app' ? 'in app' : r.channel} · received {day(r.created_at)} · due {day(r.due_at)}
          </Text>
        </View>
        <Deadline r={r} />
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
          <Text style={{ fontFamily: F.body, fontSize: 14, color: C.text }}>{r.details || 'No details given.'}</Text>
          {r.member_id ? null : (
            <Text style={{ fontFamily: F.body, fontSize: 12, color: C.soft }}>No UNMUTE account with this email. Check who is asking before sharing any data.</Text>
          )}
          {r.handled_by_name ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.soft }}>Last handled by {r.handled_by_name}{r.closed_at ? ` · closed ${day(r.closed_at)}` : ''}</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(['open', 'in_progress', 'done', 'refused'] as const).map((s) => (
              <Chip key={s} label={s === 'refused' ? 'Refused (give a reason)' : STATUS[s]} selected={status === s} onPress={() => setStatus(s)} />
            ))}
          </View>
          <Field
            label="Reply to the member"
            hint="They read this in the app (Settings → Privacy → My privacy requests). For email requests, also send it by email."
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={2000}
          />
          <ErrorText>{err}</ErrorText>
          <Button label="Save" onPress={save} loading={busy} style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 18 }} />
        </View>
      ) : null}
    </View>
  );
}

function LogForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [kind, setKind] = useState<RequestKind | null>(null);
  const [received, setReceived] = useState(today());
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    if (!kind) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(received)) return setErr('Received date: use YYYY-MM-DD.');
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('admin_log_privacy_request', {
      p_email: email,
      p_kind: kind,
      p_details: details,
      p_channel: 'email',
      p_received: received,
    });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    onDone();
  }
  return (
    <Section title="Log a request that came by email">
      <View style={{ gap: 12, maxWidth: 640 }}>
        <Field label="Their email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {KINDS.map((k) => (
            <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
          ))}
        </View>
        <Field label="Date received" hint="The 30 days start from this date (YYYY-MM-DD)." value={received} onChangeText={setReceived} />
        <Field label="What they asked" value={details} onChangeText={setDetails} multiline maxLength={2000} />
        <ErrorText>{err}</ErrorText>
        <Button label="Log request" onPress={save} loading={busy} disabled={!kind || email.trim().length < 3} style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 18 }} />
      </View>
    </Section>
  );
}
