// US-PRIV-06: members ask about their data in the app and follow each request.
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Card, Chip, ErrorText, Field, Header, Loading, Screen, Small, Title } from '@/components/ui';
import { PRIVACY_EMAIL } from '@/lib/legal';
import { KINDS, kindLabel, STATUS, type RequestKind } from '@/lib/privacy-requests';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Mine = {
  id: string;
  created_at: string;
  due_at: string;
  kind: string;
  details: string | null;
  status: string;
  response_note: string | null;
  closed_at: string | null;
};
const day = (t: string) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function PrivacyRequests() {
  const list = useLoad(async () => (must(await supabase.rpc('my_privacy_requests')) ?? []) as Mine[], []);
  const [kind, setKind] = useState<RequestKind | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send() {
    if (!kind) return;
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('submit_privacy_request', { p_kind: kind, p_details: details });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    setSent(true);
    setKind(null);
    setDetails('');
    list.refresh();
  }

  if (!list.loaded) return <Loading />;
  const hint = KINDS.find((k) => k.key === kind)?.hint;
  return (
    <Screen>
      <Header />
      <Title style={{ marginTop: 8 }}>My privacy requests.</Title>
      <Body style={{ marginTop: 8 }}>
        Ask to see, correct or delete your data, stop a use, name a nominee, or complain. We reply within 30 days. You can also write to {PRIVACY_EMAIL}.
      </Body>

      <Card style={{ marginTop: 18, gap: 12 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>What would you like?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {KINDS.map((k) => (
            <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => { setKind(k.key); setSent(false); }} />
          ))}
        </View>
        {hint ? <Small>{hint}</Small> : null}
        <Field
          label="Tell us more (optional)"
          value={details}
          onChangeText={setDetails}
          multiline
          maxLength={2000}
          placeholder="For example, what is wrong and what it should say"
        />
        <ErrorText>{err}</ErrorText>
        {sent ? <Small style={{ color: C.friendship }}>{"Sent. We'll reply here within 30 days."}</Small> : null}
        <Button label="Send request" onPress={send} loading={busy} disabled={!kind} />
      </Card>

      <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 19, color: C.text, marginTop: 26, marginBottom: 10 }}>
        Your requests
      </Text>
      <ErrorText>{list.error}</ErrorText>
      {!list.data?.length ? (
        <Small>None yet.</Small>
      ) : (
        <View style={{ gap: 10, marginBottom: 20 }}>
          {list.data.map((r) => {
            const closed = r.status === 'done' || r.status === 'refused';
            return (
              <Card key={r.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text, flex: 1 }}>{kindLabel(r.kind)}</Text>
                  <Text style={{ fontFamily: F.bold, fontSize: 13, color: closed ? C.friendship : C.emberLight }}>{STATUS[r.status] ?? r.status}</Text>
                </View>
                <Small style={{ fontSize: 12 }}>
                  Sent {day(r.created_at)}
                  {closed && r.closed_at ? ` · answered ${day(r.closed_at)}` : ` · reply by ${day(r.due_at)}`}
                </Small>
                {r.details ? <Body style={{ fontSize: 14 }}>{r.details}</Body> : null}
                {r.response_note ? (
                  <View style={{ marginTop: 4, padding: 12, borderRadius: 12, backgroundColor: C.ink }}>
                    <Small style={{ fontFamily: F.semi, color: C.text }}>Our reply</Small>
                    <Body style={{ fontSize: 14, marginTop: 2 }}>{r.response_note}</Body>
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
