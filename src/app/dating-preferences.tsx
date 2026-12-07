import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { AgeBandPicker, CityPicker } from '@/components/pickers';
import { Button, Chip, ErrorText, Header, Loading, Screen, Small, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { INTENTS, type Intent } from '@/lib/constants';
import { loadPrefs, savePrefs } from '@/lib/prefs';
import { friendlyError, supabase } from '@/lib/supabase';
import { C } from '@/theme';

export default function DatingPreferences() {
  const { session, profile, refreshProfile } = useAuth();
  const [ready, setReady] = useState(false);
  const [intent, setIntent] = useState<Intent | null>(profile?.dating_intent ?? null);
  const [min, setMin] = useState<number | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    loadPrefs()
      .then((p) => {
        setMin(p.dating_age_min);
        setMax(p.dating_age_max);
        setCities(p.dating_cities ?? []);
      })
      .catch((e) => setErr(friendlyError(e)))
      .finally(() => setReady(true));
  }, []);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const { error } = await supabase.from('profiles').update({ dating_intent: intent }).eq('id', session!.user.id);
      if (error) throw error;
      await savePrefs(session!.user.id, { dating_age_min: min, dating_age_max: max, dating_cities: cities.length ? cities : null });
      await refreshProfile();
      goBack('/connect');
    } catch (e) {
      setErr(friendlyError(e as Error));
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <Loading />;
  return (
    <Screen footer={<Button label="Save preferences" color={C.dating} onPress={save} loading={busy} />}>
      <Header title="Dating preferences" tone={C.dating} />
      <View style={{ gap: 22, marginTop: 8 }}>
        <View style={{ gap: 10 }}>
          <Text style={s.label}>I&apos;m looking for</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(INTENTS) as Intent[]).map((k) => (
              <Chip key={k} label={INTENTS[k]} selected={intent === k} onPress={() => setIntent(intent === k ? null : k)} color={C.dating} />
            ))}
          </View>
          <Small>Shown on your dating card so people know where you stand.</Small>
        </View>
        <AgeBandPicker min={min} max={max} onChange={(a, b) => (setMin(a), setMax(b))} color={C.dating} />
        <CityPicker value={cities} onChange={setCities} color={C.dating} />
        <Small>
          You&apos;ll only see people who fit these, and who you fit too. Your age and city choices are never shown to anyone.
        </Small>
        <ErrorText>{err}</ErrorText>
      </View>
    </Screen>
  );
}
