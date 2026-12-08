// Contact support (US-M19-03): a short message to the UNMUTE team.
import { useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Chip, ErrorText, Field, Header, Screen, Small, Title, goBack } from '@/components/ui';
import { friendlyError, supabase } from '@/lib/supabase';
import { C } from '@/theme';

type Topic = 'account' | 'safety' | 'bug' | 'feedback' | 'other';
const TOPICS: [Topic, string][] = [
  ['account', 'My account'],
  ['safety', 'Safety worry'],
  ['bug', 'Something is broken'],
  ['feedback', 'Idea or feedback'],
  ['other', 'Something else'],
];

export default function Support() {
  const [topic, setTopic] = useState<Topic | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send() {
    if (!topic || !message.trim()) return;
    setBusy(true);
    setErr(null);
    const { error } = await supabase.from('support_requests').insert({ topic, message: message.trim() });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    setSent(true);
  }

  if (sent) {
    return (
      <Screen footer={<Button label="Done" onPress={() => goBack('/account')} />}>
        <Header icon="close" />
        <Title style={{ marginTop: 12 }}>Thanks. We&apos;ve got your message.</Title>
        <Body style={{ marginTop: 8 }}>
          The UNMUTE team reads every message. If you are in danger right now, call 112.
        </Body>
      </Screen>
    );
  }

  return (
    <Screen footer={<Button label="Send to UNMUTE" onPress={send} loading={busy} disabled={!topic || !message.trim()} />}>
      <Header title="Contact support" icon="close" />
      <Body style={{ marginTop: 8 }}>
        Only the UNMUTE team sees this. To report a person, post or message, use Report on it instead so we can see what
        happened.
      </Body>
      <Small style={{ marginTop: 16 }}>What is it about?</Small>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {TOPICS.map(([k, label]) => (
          <Chip key={k} label={label} selected={topic === k} onPress={() => setTopic(k)} color={C.ember} />
        ))}
      </View>
      <View style={{ marginTop: 16 }}>
        <Field
          label="Your message"
          value={message}
          onChangeText={(t) => setMessage(t.slice(0, 2000))}
          multiline
          placeholder="What happened, and what would help?"
          hint={`${message.length}/2000 · Please don't include passwords or bank details.`}
        />
      </View>
      <ErrorText>{err}</ErrorText>
    </Screen>
  );
}
