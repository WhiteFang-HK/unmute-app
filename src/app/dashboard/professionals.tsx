// Professionals (US-M15-03): add, verify, edit and deactivate listings. Admins only; audited.
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Cell, DashPage, Pill, Row, tableBox } from '@/components/dash';
import { Button, Chip, Empty, ErrorText, Field, Small, Toggle } from '@/components/ui';
import { askReason } from '@/lib/ask-reason';
import { useAuth } from '@/lib/auth';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Kind = 'advocate' | 'counsellor' | 'psychologist';
type Pro = {
  id: string;
  name: string;
  kind: Kind;
  city: string | null;
  languages: string[];
  areas: string[];
  fee_text: string | null;
  bio: string | null;
  offers_couples: boolean;
  verified: boolean;
  active: boolean;
};
type Draft = Omit<Pro, 'id' | 'languages' | 'areas'> & { id: string | null; languages: string; areas: string };

const EMPTY: Draft = {
  id: null,
  name: '',
  kind: 'advocate',
  city: '',
  languages: '',
  areas: '',
  fee_text: '',
  bio: '',
  offers_couples: false,
  verified: false,
  active: true,
};
const KINDS: [Kind, string][] = [
  ['advocate', 'Family-law advocate'],
  ['counsellor', 'Counsellor'],
  ['psychologist', 'Psychologist'],
];
const list = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export default function Professionals() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const pros = useLoad(
    async () =>
      must(await supabase.from('professionals').select('id, name, kind, city, languages, areas, fee_text, bio, offers_couples, verified, active').order('name')) as Pro[],
    [],
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function edit(p: Pro) {
    setErr(null);
    setDraft({ ...p, city: p.city ?? '', fee_text: p.fee_text ?? '', bio: p.bio ?? '', languages: p.languages.join(', '), areas: p.areas.join(', ') });
  }

  function save() {
    if (!draft) return;
    if (!draft.name.trim()) return setErr('Add a name.');
    const d = draft;
    askReason(d.id ? `Save changes to ${d.name}?` : `Add ${d.name}?`, d.verified && d.active ? 'Members will see this listing in CARE.' : 'Members will not see this listing until it is verified and active.', async (reason) => {
      setBusy(true);
      setErr(null);
      const { error } = await supabase.rpc('admin_save_professional', {
        p_id: d.id,
        p_name: d.name,
        p_kind: d.kind,
        p_city: d.city,
        p_languages: list(d.languages),
        p_areas: list(d.areas),
        p_fee_text: d.fee_text,
        p_bio: d.bio,
        p_offers_couples: d.offers_couples,
        p_verified: d.verified,
        p_active: d.active,
        p_reason: reason,
      });
      setBusy(false);
      if (error) return setErr(friendlyError(error));
      setDraft(null);
      pros.reload();
    });
  }

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((cur) => (cur ? { ...cur, [k]: v } : cur));

  return (
    <DashPage
      title="Professionals"
      sub="Members only see listings that are verified and active."
      right={isAdmin && !draft ? <Button label="Add professional" style={{ height: 40, paddingHorizontal: 16 }} onPress={() => setDraft({ ...EMPTY })} /> : null}>
      {!isAdmin ? <Small>Only admins can add or change listings.</Small> : null}
      <ErrorText>{err ?? pros.error}</ErrorText>

      {draft ? (
        <View style={{ padding: 16, borderRadius: 16, backgroundColor: C.surface, gap: 12 }}>
          <Text style={{ fontFamily: F.display, fontSize: 20, color: C.text }}>{draft.id ? 'Edit listing' : 'New listing'}</Text>
          <Field label="Name as shown to members" value={draft.name} onChangeText={(t) => set('name', t)} placeholder="Adv. Priya Sharma" />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {KINDS.map(([k, label]) => (
              <Chip key={k} label={label} selected={draft.kind === k} onPress={() => set('kind', k)} color={C.care} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Field label="City (or Online)" value={draft.city ?? ''} onChangeText={(t) => set('city', t)} placeholder="Pune" />
            </View>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Field label="Fee" value={draft.fee_text ?? ''} onChangeText={(t) => set('fee_text', t)} placeholder="₹1,500 / 45 min" />
            </View>
          </View>
          <Field label="Languages, separated by commas" value={draft.languages} onChangeText={(t) => set('languages', t)} placeholder="English, Hindi" />
          <Field label="Areas of work, separated by commas" value={draft.areas} onChangeText={(t) => set('areas', t)} placeholder="Mutual consent, Child custody" />
          <Field label="Short bio" value={draft.bio ?? ''} onChangeText={(t) => set('bio', t.slice(0, 600))} multiline />
          {(
            [
              ['offers_couples', 'Offers couples or joint counselling', 'Hidden from members who say they feel unsafe at home.'],
              ['verified', 'Verified', 'Credentials and identity checked by UNMUTE.'],
              ['active', 'Active', 'Turn off to hide the listing without deleting it.'],
            ] as const
          ).map(([k, title, sub]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{title}</Text>
                <Small style={{ fontSize: 12 }}>{sub}</Small>
              </View>
              <Toggle value={draft[k]} onChange={(v) => set(k, v)} color={C.care} label={title} />
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Save" color={C.care} loading={busy} style={{ height: 42, paddingHorizontal: 20 }} onPress={save} />
            <Button label="Cancel" kind="secondary" style={{ height: 42, paddingHorizontal: 20 }} onPress={() => setDraft(null)} />
          </View>
        </View>
      ) : null}

      <View style={tableBox}>
        {(pros.data ?? []).map((p, i, all) => (
          <Row key={p.id} last={i === all.length - 1}>
            <Cell grow>
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{p.name}</Text>
              <Small style={{ fontSize: 12 }}>
                {KINDS.find(([k]) => k === p.kind)?.[1]} · {p.city ?? 'No city'} · {p.languages.join(', ') || 'No languages'}
              </Small>
            </Cell>
            <Cell w={260}>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                <Pill label={p.verified ? 'VERIFIED' : 'NOT VERIFIED'} tone={p.verified ? C.friendship : C.community} />
                <Pill label={p.active ? 'ACTIVE' : 'INACTIVE'} tone={p.active ? C.soft : C.emberLight} />
                {p.offers_couples ? <Pill label="COUPLES" tone={C.care} /> : null}
              </View>
            </Cell>
            <Cell w={100}>
              {isAdmin ? <Button label="Edit" kind="secondary" style={{ height: 36, paddingHorizontal: 12 }} onPress={() => edit(p)} /> : null}
            </Cell>
          </Row>
        ))}
        {pros.loaded && !pros.data?.length ? <Empty icon="briefcase" title="No professionals yet" /> : null}
      </View>
    </DashPage>
  );
}
