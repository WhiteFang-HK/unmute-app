import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { AgeBandPicker, CityPicker } from '@/components/pickers';
import { Button, Chip, ErrorText, Header, Loading, Screen, Small, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadPrefs, savePrefs } from '@/lib/prefs';
import { friendlyError } from '@/lib/supabase';
import { C, F } from '@/theme';

export default function FriendFilters() {
  const { session } = useAuth();
  const [ready, setReady] = useState(false);
  const [min, setMin] = useState<number | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [lang, setLang] = useState<'en' | 'hi' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    loadPrefs()
      .then((p) => {
        setMin(p.friend_age_min);
        setMax(p.friend_age_max);
        setCities(p.friend_cities ?? []);
        setLang(p.friend_language);
      })
      .catch((e) => setErr(friendlyError(e)))
      .finally(() => setReady(true));
  }, []);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      await savePrefs(session!.user.id, {
        friend_age_min: min,
        friend_age_max: max,
        friend_cities: cities.length ? cities : null,
        friend_language: lang,
      });
      goBack('/connect');
    } catch (e) {
      setErr(friendlyError(e as Error));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setMin(null);
    setMax(null);
    setCities([]);
    setLang(null);
  }

  if (!ready) return <Loading />;
  return (
    <Screen footer={<Button label="Show people" color={C.friendship} onPress={save} loading={busy} />}>
      <Header
        title="Friendship filters"
        tone={C.friendship}
        right={
          <Pressable accessibilityRole="button" onPress={reset} hitSlop={8}>
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.soft }}>Reset</Text>
          </Pressable>
        }
      />
      <View style={{ gap: 22, marginTop: 8 }}>
        <AgeBandPicker min={min} max={max} onChange={(a, b) => (setMin(a), setMax(b))} color={C.friendship} />
        <CityPicker value={cities} onChange={setCities} color={C.friendship} />
        <View style={{ gap: 10 }}>
          <Text style={s.label}>Language</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Any" selected={lang === null} onPress={() => setLang(null)} color={C.friendship} />
            <Chip label="English" selected={lang === 'en'} onPress={() => setLang('en')} color={C.friendship} />
            <Chip label="हिन्दी" selected={lang === 'hi'} onPress={() => setLang('hi')} color={C.friendship} />
          </View>
        </View>
        <Small>Ages are matched in 5-year steps and nobody&apos;s exact age is ever shown.</Small>
        <ErrorText>{err}</ErrorText>
      </View>
    </Screen>
  );
}
