import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Chip, Empty, ErrorText, Header, Screen, Small, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Article = { id: string; title: string; stage: string; minutes: number; published: boolean };
type Pro = {
  id: string;
  name: string;
  kind: string;
  city: string | null;
  languages: string[];
  areas: string[];
  fee_text: string | null;
  offers_couples: boolean;
};

const STAGES = [
  ['all', 'All'],
  ['deciding', 'Deciding'],
  ['preparing', 'Preparing'],
  ['underway', 'Underway'],
  ['after', 'After'],
] as const;
const KIND = { advocate: 'Family-law advocate', counsellor: 'Counsellor', psychologist: 'Psychologist' } as Record<string, string>;

export default function Care() {
  const { safe } = useLocalSearchParams<{ safe?: string }>();
  const [stage, setStage] = useState('all');
  const [kind, setKind] = useState<string>('all');
  const [lang, setLang] = useState<string>('all');
  const [city, setCity] = useState<string>('all');
  const articles = useLoad(async () => must(await supabase.from('articles').select('id, title, stage, minutes, published').order('title')) as Article[], []);
  const pros = useLoad(async () => must(await supabase.from('professionals').select('id, name, kind, city, languages, areas, fee_text, offers_couples').order('kind')) as Pro[], []);
  const shown = (articles.data ?? []).filter((a) => stage === 'all' || a.stage === stage);
  const allPros = (pros.data ?? []).filter((p) => !(safe && p.offers_couples));
  const langs = [...new Set(allPros.flatMap((p) => p.languages))].sort();
  const cities = [...new Set(allPros.map((p) => p.city).filter(Boolean) as string[])].sort();
  const proShown = allPros.filter(
    (p) => (kind === 'all' || p.kind === kind) && (lang === 'all' || p.languages.includes(lang)) && (city === 'all' || p.city === city),
  );

  return (
    <Screen>
      <Header eyebrow="UNMUTE CARE" tone={C.care} />
      <Title style={{ marginTop: 6 }}>Clarity, privately.</Title>
      <Body style={{ marginTop: 10 }}>Plain-language guides, and verified advocates and counsellors you can contact directly.</Body>
      <View style={{ marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: '#1D1A26' }}>
        <Small style={{ color: C.care }}>
          General information, not legal advice. For your situation, speak to a professional.
        </Small>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/care-journey')}
        style={{ marginTop: 16, padding: 16, borderRadius: 18, backgroundColor: C.care, gap: 4 }}>
        <Text style={{ fontFamily: F.display, fontSize: 19, color: C.ink }}>Find my next step</Text>
        <Text style={{ fontFamily: F.semi, fontSize: 13, lineHeight: 18, color: C.ink }}>
          3 quick questions. Get guides, who to talk to, and questions to ask. Nothing is saved.
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/care-journey?helplines=1')} style={{ marginTop: 8 }} hitSlop={6}>
        <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.emberLight }}>Don&apos;t feel safe? See helplines: 112 · 181 · 14490 · 14416</Text>
      </Pressable>

      <Text style={sectionLabel}>GUIDES</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {STAGES.map(([v, l]) => (
          <Chip key={v} label={l} selected={stage === v} onPress={() => setStage(v)} color={C.care} />
        ))}
      </View>
      <ErrorText>{articles.error ?? pros.error}</ErrorText>
      <View style={{ gap: 8, marginTop: 10 }}>
        {shown.map((a) => (
          <Pressable
            key={a.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/article/[id]', params: { id: a.id } })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: C.surface }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 15, lineHeight: 20, color: C.text }}>{a.title}</Text>
              <Small style={{ marginTop: 2 }}>
                {a.minutes} min read{a.published ? '' : ' · DRAFT, staff only until reviewed'}
              </Small>
            </View>
            <Feather name="chevron-right" size={18} color={C.muted} />
          </Pressable>
        ))}
        {articles.loaded && shown.length === 0 ? <Empty icon="book-open" title="No guides for this stage yet" /> : null}
      </View>

      <Text style={sectionLabel}>PROFESSIONALS</Text>
      {safe ? <Small style={{ marginTop: 6 }}>Showing advocates and counsellors who work one-to-one. Couples counselling is hidden.</Small> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {[['all', 'All'], ['advocate', 'Advocates'], ['counsellor', 'Counsellors'], ['psychologist', 'Psychologists']].map(([v, l]) => (
          <Chip key={v} label={l} selected={kind === v} onPress={() => setKind(v)} color={C.care} />
        ))}
      </View>
      {langs.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          <Chip label="Any language" selected={lang === 'all'} onPress={() => setLang('all')} color={C.care} />
          {langs.map((l) => (
            <Chip key={l} label={l} selected={lang === l} onPress={() => setLang(l)} color={C.care} />
          ))}
        </View>
      ) : null}
      {cities.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          <Chip label="Any city" selected={city === 'all'} onPress={() => setCity('all')} color={C.care} />
          {cities.map((c) => (
            <Chip key={c} label={c} selected={city === c} onPress={() => setCity(c)} color={C.care} />
          ))}
        </View>
      ) : null}
      <View style={{ gap: 8, marginTop: 10 }}>
        {proShown.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/professional/[id]', params: { id: p.id } })}
            style={{ padding: 14, borderRadius: 16, backgroundColor: C.surface, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 15, color: C.text }}>{p.name}</Text>
              <Feather name="check-circle" size={14} color={C.care} />
            </View>
            <Small>{[KIND[p.kind] ?? p.kind, p.city, p.languages.join(', ')].filter(Boolean).join(' · ')}</Small>
            <Small style={{ color: C.softer }}>{p.areas.join(' · ')}</Small>
          </Pressable>
        ))}
        {pros.loaded && !proShown.length ? <Empty icon="search" title="No one matches these filters" body="Try another language or city." /> : null}
      </View>
    </Screen>
  );
}

const sectionLabel = { marginTop: 24, fontFamily: F.heavy, fontSize: 12, letterSpacing: 1.2, color: C.muted } as const;
