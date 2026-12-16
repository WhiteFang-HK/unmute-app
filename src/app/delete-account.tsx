import { useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Card, ErrorText, Field, Header, Screen, Small, Title, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { removeAllMyPhotos } from '@/lib/photos';
import { friendlyError, supabase } from '@/lib/supabase';
import { C } from '@/theme';

export default function DeleteAccount() {
  const { session, signOut } = useAuth();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setErr(null);
    // Photos live in file storage, which only the app can clear, so remove them first.
    // If that fails, stop: the server would refuse anyway rather than leave photos behind.
    try {
      if (session) await removeAllMyPhotos(session.user.id);
    } catch {
      setBusy(false);
      return setErr("We couldn't remove your photos just now, so nothing was deleted. Check your connection and try again.");
    }
    const { error } = await supabase.rpc('delete_my_account', { p_confirm: confirm.trim().toUpperCase() });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    await signOut();
  }

  return (
    <Screen
      footer={
        <View style={{ gap: 10 }}>
          <Button label="Delete my account" onPress={remove} loading={busy} disabled={confirm.trim().toUpperCase() !== 'DELETE'} />
          <Button label="Keep my account" kind="secondary" onPress={() => goBack('/profile')} />
        </View>
      }>
      <Header icon="close" />
      <Title style={{ marginTop: 8 }}>Delete your account?</Title>
      <Body style={{ marginTop: 12 }}>This can&apos;t be undone. We&apos;ll permanently remove:</Body>
      <Card style={{ marginTop: 12, gap: 6 }}>
        <Body style={{ fontSize: 15 }}>• Your profile, photos, interests and private details</Body>
        <Body style={{ fontSize: 15 }}>• Your posts, replies and reactions</Body>
        <Body style={{ fontSize: 15 }}>• Your chats, friend connections and matches</Body>
        <Body style={{ fontSize: 15 }}>• Your CARE enquiries, plans and mood check-ins</Body>
        <Body style={{ fontSize: 15 }}>• Your consents, settings and notifications</Body>
      </Card>
      <Small style={{ marginTop: 12 }}>
        Want a copy first? Go back and use “Download my data”. If you just need space, “Pause my account” in Profile › Account &amp; help hides everything you&apos;ve shared without deleting it.
      </Small>
      <View style={{ marginTop: 18, gap: 8 }}>
        <Field label='Type DELETE to confirm' value={confirm} onChangeText={setConfirm} autoCapitalize="characters" placeholder="DELETE" />
        <ErrorText>{err}</ErrorText>
      </View>
      <Small style={{ marginTop: 8, color: C.muted }}>A record that an account was deleted (with no personal details) is kept for safety audits.</Small>
    </Screen>
  );
}
