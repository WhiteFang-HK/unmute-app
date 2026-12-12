// Consent history (US-M04-02): every consent given or withdrawn, with the policy version and date.
import { Text, View } from 'react-native';

import { Body, Empty, ErrorText, Header, Loading, Screen, Small } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Legal = { id: number; terms_version: string; privacy_version: string; accepted_at: string };
type Consent = { id: number; pillar: 'community' | 'friendship' | 'dating' | 'care'; policy_version: string; given: boolean; created_at: string };

const NAME: Record<Consent['pillar'], [string, string]> = {
  community: ['Community', C.community],
  friendship: ['Friendship discovery', C.friendship],
  dating: ['Dating', C.dating],
  care: ['UNMUTE CARE', C.care],
};

function when(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function ConsentHistory() {
  const list = useLoad(
    async () => must(await supabase.from('consents').select('id, pillar, policy_version, given, created_at').order('created_at', { ascending: false })) as Consent[],
    [],
  );
  const legal = useLoad(
    async () => must(await supabase.from('legal_acceptances').select('id, terms_version, privacy_version, accepted_at').order('accepted_at', { ascending: false })) as Legal[],
    [],
  );
  if (!list.loaded || !legal.loaded) return <Loading />;
  return (
    <Screen>
      <Header title="My consents" />
      <Body style={{ marginTop: 8 }}>
        Each time you turn a part of UNMUTE on or off, we record it with the version of the rules you agreed to. Only you
        can see this list.
      </Body>
      <ErrorText>{list.error ?? legal.error}</ErrorText>
      {(legal.data ?? []).length ? (
        <View style={{ borderRadius: 18, backgroundColor: C.surface, paddingHorizontal: 14, marginTop: 16 }}>
          {(legal.data ?? []).map((a, i, all) => (
            <View
              key={a.id}
              accessibilityLabel={`Accepted Terms version ${a.terms_version} and Privacy notice version ${a.privacy_version}, ${when(a.accepted_at)}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i < all.length - 1 ? 1 : 0, borderBottomColor: C.line }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.ember }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>Terms and Privacy notice</Text>
                <Small style={{ fontSize: 12 }}>
                  Terms {a.terms_version} · Privacy {a.privacy_version} · {when(a.accepted_at)}
                </Small>
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.friendship }}>Accepted</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ borderRadius: 18, backgroundColor: C.surface, paddingHorizontal: 14, marginTop: 16 }}>
        {(list.data ?? []).map((c, i, all) => {
          const [name, color] = NAME[c.pillar];
          return (
            <View
              key={c.id}
              accessibilityLabel={`${name}: ${c.given ? 'turned on' : 'turned off'}, version ${c.policy_version}, ${when(c.created_at)}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i < all.length - 1 ? 1 : 0, borderBottomColor: C.line }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>{name}</Text>
                <Small style={{ fontSize: 12 }}>
                  Rules {c.policy_version} · {when(c.created_at)}
                </Small>
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 13, color: c.given ? C.friendship : C.muted }}>{c.given ? 'On' : 'Off'}</Text>
            </View>
          );
        })}
      </View>
      {list.data && list.data.length === 0 ? <Empty icon="check-square" title="Nothing recorded yet" /> : null}
    </Screen>
  );
}
