// "Before You Decide": find my next step (US-M14-03).
// Answers are kept on this screen only; nothing is stored unless the member saves a note.
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { Button, Chip, ErrorText, Header, Screen, Small, Title, goBack } from '@/components/ui';
import { HELPLINES } from '@/lib/helplines';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/theme';

type Stage = 'deciding' | 'preparing' | 'underway' | 'after';
type Topic = 'legal' | 'money' | 'children' | 'wellbeing' | 'safety' | 'family';
type Safety = 'safe' | 'unsafe' | 'skip';
type Article = { id: string; title: string; stage: Stage; minutes: number; topics: Topic[]; published: boolean };

const STAGES: [Stage, string, string][] = [
  ['deciding', 'Thinking it through', "I haven't decided yet"],
  ['preparing', 'Getting ready', "I've decided and I'm preparing"],
  ['underway', 'Proceedings underway', 'A case or mediation has started'],
  ['after', 'After separation or divorce', "It's done and I'm rebuilding"],
];
const TOPICS: [Topic, string][] = [
  ['legal', 'The legal process'],
  ['money', 'Money and property'],
  ['children', 'Children and parenting'],
  ['wellbeing', 'How I’m feeling'],
  ['safety', 'Safety at home'],
  ['family', 'Telling family'],
];

const WHO: Record<Topic, string> = {
  legal: 'a family-law advocate',
  money: 'a family-law advocate',
  children: 'a counsellor (and an advocate for custody questions)',
  wellbeing: 'a counsellor or psychologist',
  safety: 'a helpline first (see Helplines above), then an advocate',
  family: 'a counsellor',
};

const QUESTIONS: Record<Topic, string[]> = {
  legal: [
    'Which route fits my situation: mutual consent or contested?',
    'Roughly how long could this take, and what are the main steps?',
    'What documents should I start gathering now?',
  ],
  money: [
    'How are maintenance and alimony usually worked out?',
    'What should I know about property in both our names?',
    'What will your fees be, and how are they charged?',
  ],
  children: [
    'How do courts usually decide custody and visiting time?',
    'How can I talk to my children about this at their age?',
  ],
  wellbeing: ['How often would we meet, and what does a session look like?', 'What can I do between sessions when things feel heavy?'],
  safety: ['What protection can the law give me right now?', 'How do I keep my documents and phone safe?'],
  family: ['How do I handle family members who take sides?'],
};

export default function CareJourney() {
  // "Don't feel safe?" on the CARE screen opens the helplines straight away (?helplines=1).
  const { helplines } = useLocalSearchParams<{ helplines?: string }>();
  const [step, setStep] = useState(helplines === '1' ? 3 : 0);
  const [stage, setStage] = useState<Stage | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [safety, setSafety] = useState<Safety | null>(null);
  const [guides, setGuides] = useState<Article[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const unsafe = safety === 'unsafe';
  const focus: Topic[] = unsafe && !topics.includes('safety') ? ['safety', ...topics] : topics;
  const questions = focus.flatMap((t) => QUESTIONS[t]).slice(0, 8);

  async function showPlan() {
    setErr(null);
    setBusy(true);
    const { data, error } = await supabase.from('articles').select('id, title, stage, minutes, topics, published');
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    const all = (data as Article[]) ?? [];
    const score = (a: Article) => (a.stage === stage ? 2 : 0) + a.topics.filter((t) => focus.includes(t)).length * 3;
    setGuides(all.filter((a) => score(a) > 0).sort((a, b) => score(b) - score(a)).slice(0, 5));
    setStep(unsafe ? 3 : 4);
  }

  async function saveQuestions() {
    setErr(null);
    setBusy(true);
    const { error } = await supabase.from('care_notes').insert(questions.map((q) => ({ body: q })));
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    setSaved(true);
  }

  const disclaimer = <Small style={{ marginTop: 16, fontSize: 12 }}>General information, not legal or medical advice. Your answers here are not saved.</Small>;

  // Step 3: safety first
  if (step === 3) {
    return (
      <Screen footer={<Button label={stage ? 'Continue to my plan' : 'Find my next step'} color={C.care} onPress={() => setStep(stage ? 4 : 0)} />}>
        <Header eyebrow="Your safety first" tone={C.care} />
        <Title style={{ marginTop: 6 }}>You deserve to be safe.</Title>
        <Small style={{ marginTop: 10, fontSize: 15, lineHeight: 22 }}>
          If you are in danger right now, call 112. These free services can listen, advise and connect you to police, shelters, counselling and legal help.
        </Small>
        <View style={{ gap: 10, marginTop: 16 }}>
          {HELPLINES.map((h) => (
            <Pressable
              key={h.dial}
              accessibilityRole="button"
              accessibilityLabel={`Call ${h.name}, ${h.number}`}
              onPress={() => Linking.openURL(`tel:${h.dial}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: C.surface }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.care, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="phone" size={18} color={C.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.text }}>
                  {h.number} · {h.name}
                </Text>
                <Small style={{ fontSize: 12 }}>
                  {h.who}. {h.note}
                </Small>
              </View>
            </Pressable>
          ))}
        </View>
        <Small style={{ marginTop: 14 }}>If someone checks your phone, you can clear this screen by going back. UNMUTE doesn&apos;t store this answer.</Small>
      </Screen>
    );
  }

  // Step 4: the plan
  if (step === 4) {
    return (
      <Screen footer={<Button label="Done" color={C.care} onPress={() => goBack('/care')} />}>
        <Header eyebrow="Your next step" tone={C.care} />
        <Title style={{ marginTop: 6 }}>Here&apos;s a place to start.</Title>
        {unsafe ? (
          <Pressable accessibilityRole="button" onPress={() => setStep(3)} style={{ marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: '#2A1E24' }}>
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.emberLight }}>Helplines: 112 · 181 · 14490 · 14416 ›</Text>
          </Pressable>
        ) : null}

        <Text style={label}>WHO TO TALK TO</Text>
        {focus.length ? (
          [...new Set(focus.map((t) => WHO[t]))].map((w) => (
            <Text key={w} style={{ fontFamily: F.semi, fontSize: 15, lineHeight: 22, color: C.text, marginTop: 6 }}>
              • {w[0].toUpperCase() + w.slice(1)}
            </Text>
          ))
        ) : (
          <Small style={{ marginTop: 6 }}>Browse the guides and professionals in CARE whenever you&apos;re ready.</Small>
        )}
        {unsafe ? <Small style={{ marginTop: 8 }}>Where there is abuse, joint or couples counselling is not recommended.</Small> : null}
        <Button
          label="See verified professionals"
          kind="secondary"
          style={{ marginTop: 12 }}
          onPress={() => router.push({ pathname: '/care', params: { safe: unsafe ? '1' : undefined } })}
        />

        <Text style={label}>GUIDES FOR YOU</Text>
        <View style={{ gap: 8, marginTop: 8 }}>
          {(guides ?? []).map((a) => (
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
          {guides && !guides.length ? <Small>No guides match yet. More are being written.</Small> : null}
        </View>

        {questions.length ? (
          <>
            <Text style={label}>QUESTIONS TO ASK</Text>
            {questions.map((q) => (
              <Text key={q} style={{ fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.softer, marginTop: 6 }}>
                • {q}
              </Text>
            ))}
            <Button
              label={saved ? 'Saved to my private notes' : 'Save these to my private notes'}
              color={C.care}
              kind={saved ? 'secondary' : 'primary'}
              disabled={saved}
              loading={busy}
              onPress={saveQuestions}
              style={{ marginTop: 12 }}
            />
          </>
        ) : null}
        <ErrorText>{err}</ErrorText>
        {disclaimer}
      </Screen>
    );
  }

  // Steps 0–2: questions
  const canNext = step === 0 ? Boolean(stage) : step === 1 ? true : Boolean(safety);
  return (
    <Screen
      footer={
        <Button
          label={step === 2 ? 'Show my plan' : 'Next'}
          color={C.care}
          disabled={!canNext}
          loading={busy}
          onPress={() => (step === 2 ? showPlan() : setStep(step + 1))}
        />
      }>
      <Header eyebrow={`Find my next step · ${step + 1} of 3`} tone={C.care} />
      {step === 0 ? (
        <>
          <Title style={{ marginTop: 6 }}>Where are you right now?</Title>
          <View style={{ gap: 8, marginTop: 16 }}>
            {STAGES.map(([v, t, sub]) => (
              <Pressable
                key={v}
                accessibilityRole="radio"
                accessibilityState={{ checked: stage === v }}
                onPress={() => setStage(v)}
                style={{ padding: 14, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: stage === v ? C.care : 'transparent' }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{t}</Text>
                <Small>{sub}</Small>
              </Pressable>
            ))}
          </View>
        </>
      ) : step === 1 ? (
        <>
          <Title style={{ marginTop: 6 }}>What&apos;s on your mind?</Title>
          <Small style={{ marginTop: 8 }}>Pick any that apply, or none.</Small>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            {TOPICS.map(([v, l]) => (
              <Chip key={v} label={l} color={C.care} selected={topics.includes(v)} onPress={() => setTopics(topics.includes(v) ? topics.filter((x) => x !== v) : [...topics, v])} />
            ))}
          </View>
        </>
      ) : (
        <>
          <Title style={{ marginTop: 6 }}>Do you feel safe at home?</Title>
          <Small style={{ marginTop: 8, fontSize: 15, lineHeight: 22 }}>
            Has anyone hurt you, threatened you, or made you afraid? This helps us show you the right support. It isn&apos;t saved.
          </Small>
          <View style={{ gap: 8, marginTop: 16 }}>
            {(
              [
                ['safe', 'I feel safe'],
                ['unsafe', "I don't feel safe, or someone has hurt or threatened me"],
                ['skip', "I'd rather not say"],
              ] as [Safety, string][]
            ).map(([v, t]) => (
              <Pressable
                key={v}
                accessibilityRole="radio"
                accessibilityState={{ checked: safety === v }}
                onPress={() => setSafety(v)}
                style={{ padding: 14, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: safety === v ? C.care : 'transparent' }}>
                <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{t}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {step > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => setStep(step - 1)} style={{ marginTop: 16 }} hitSlop={6}>
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.soft }}>Back</Text>
        </Pressable>
      ) : null}
      <ErrorText>{err}</ErrorText>
      {disclaimer}
    </Screen>
  );
}

const label = { marginTop: 22, fontFamily: F.heavy, fontSize: 12, letterSpacing: 1.2, color: C.muted } as const;
