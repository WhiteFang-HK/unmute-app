// Members (US-M18-01): search, suspend, restrict, reinstate, set role. Every change asks for a reason and is audited.
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Cell, DashPage, Pill, Row, tableBox } from '@/components/dash';
import { Button, Chip, Empty, ErrorText, Field, Small, timeAgo } from '@/components/ui';
import { askReason } from '@/lib/ask-reason';
import { useAuth } from '@/lib/auth';
import { friendlyError, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';
import { C, F } from '@/theme';

type Member = {
  id: string;
  display_name: string | null;
  role: 'member' | 'moderator' | 'admin' | 'professional';
  status: 'active' | 'restricted' | 'suspended';
  paused: boolean;
  onboarding_step: string;
  joined_at: string;
  last_seen_at: string | null;
  open_reports: number;
  total: number;
};

const PAGE = 50;

// Last seen is stored to the hour, so anything inside the last hour reads as "this hour".
function seen(at: string | null) {
  if (!at) return 'not seen yet';
  return Date.now() - new Date(at).getTime() < 60 * 60 * 1000 ? 'seen this hour' : `seen ${timeAgo(at)}`;
}
const STATUS_TONE = { active: C.friendship, restricted: C.community, suspended: C.emberLight } as const;
const ROLES: Member['role'][] = ['member', 'moderator', 'admin', 'professional'];

export default function Members() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const list = useLoad(
    async () => must(await supabase.rpc('admin_members', { p_query: search || null, p_limit: PAGE, p_offset: page * PAGE })) as Member[],
    [search, page],
  );
  const total = list.data?.[0]?.total ?? 0;

  function act(title: string, body: string, call: (reason: string) => PromiseLike<{ error: unknown }>) {
    askReason(title, body, async (reason) => {
      setErr(null);
      const { error } = await call(reason);
      if (error) setErr(friendlyError(error));
      list.reload();
    });
  }

  return (
    <DashPage title="Members" sub={`${total} ${search ? 'matching' : 'in total'}. Email, date of birth and relationship stage are never shown here.`}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Field
            label="Search by display name"
            value={q}
            onChangeText={setQ}
            placeholder="e.g. Monsoon_Reader"
            returnKeyType="search"
            onSubmitEditing={() => {
              setPage(0);
              setSearch(q.trim());
            }}
          />
        </View>
        <Button
          label="Search"
          style={{ height: 52, paddingHorizontal: 20 }}
          onPress={() => {
            setPage(0);
            setSearch(q.trim());
          }}
        />
      </View>
      <ErrorText>{err ?? list.error}</ErrorText>

      <View style={tableBox}>
        {(list.data ?? []).map((m, i, all) => {
          const self = m.id === profile?.id;
          const expanded = open === m.id;
          return (
            <View key={m.id}>
              <Row last={i === all.length - 1 && !expanded}>
                <Cell grow>
                  <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>
                    {m.display_name ?? '(no name yet)'} {self ? <Text style={{ color: C.muted }}>(you)</Text> : null}
                  </Text>
                  <Small style={{ fontSize: 12 }}>
                    Joined {timeAgo(m.joined_at)} · {seen(m.last_seen_at)}
                    {m.onboarding_step !== 'done' ? ` · onboarding: ${m.onboarding_step}` : ''}
                  </Small>
                </Cell>
                <Cell w={110}>
                  <Pill label={m.role.toUpperCase()} tone={m.role === 'admin' ? C.ember : m.role === 'moderator' ? C.community : C.soft} />
                </Cell>
                <Cell w={130}>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    <Pill label={m.status.toUpperCase()} tone={STATUS_TONE[m.status]} />
                    {m.paused ? <Pill label="PAUSED" tone={C.muted} /> : null}
                  </View>
                </Cell>
                <Cell w={110}>
                  <Text style={{ fontFamily: F.semi, fontSize: 13, color: m.open_reports ? C.emberLight : C.muted }}>
                    {m.open_reports} open {m.open_reports === 1 ? 'report' : 'reports'}
                  </Text>
                </Cell>
                <Cell w={90}>
                  {!self ? (
                    <Button label={expanded ? 'Close' : 'Manage'} kind="secondary" style={{ height: 36, paddingHorizontal: 12 }} onPress={() => setOpen(expanded ? null : m.id)} />
                  ) : null}
                </Cell>
              </Row>
              {expanded ? (
                <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10, borderBottomWidth: i === all.length - 1 ? 0 : 1, borderBottomColor: C.line }}>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {m.status !== 'suspended' ? (
                      <Button
                        label="Suspend"
                        style={{ height: 38, paddingHorizontal: 14 }}
                        onPress={() =>
                          act(`Suspend ${m.display_name}?`, 'They will be locked out of UNMUTE and hidden from everyone. They can appeal.', (reason) =>
                            supabase.rpc('admin_set_member_status', { p_user: m.id, p_status: 'suspended', p_reason: reason }),
                          )
                        }
                      />
                    ) : null}
                    {m.status === 'active' ? (
                      <Button
                        label="Restrict"
                        kind="secondary"
                        style={{ height: 38, paddingHorizontal: 14 }}
                        onPress={() =>
                          act(`Restrict ${m.display_name}?`, 'They can browse but not post, reply or message. They can appeal.', (reason) =>
                            supabase.rpc('admin_set_member_status', { p_user: m.id, p_status: 'restricted', p_reason: reason }),
                          )
                        }
                      />
                    ) : (
                      <Button
                        label="Reinstate"
                        kind="secondary"
                        style={{ height: 38, paddingHorizontal: 14 }}
                        onPress={() =>
                          act(`Reinstate ${m.display_name}?`, 'Their account returns to normal.', (reason) =>
                            supabase.rpc('admin_set_member_status', { p_user: m.id, p_status: 'active', p_reason: reason }),
                          )
                        }
                      />
                    )}
                  </View>
                  {isAdmin ? (
                    <View style={{ gap: 6 }}>
                      <Small>Role (admins only)</Small>
                      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                        {ROLES.map((r) => (
                          <Chip
                            key={r}
                            label={r}
                            selected={m.role === r}
                            onPress={() =>
                              r !== m.role &&
                              act(`Make ${m.display_name} ${r === 'admin' ? 'an' : 'a'} ${r}?`, r === 'admin' ? 'Admins can change roles and manage everything.' : 'This changes what they can see and do.', (reason) =>
                                supabase.rpc('admin_set_role', { p_user: m.id, p_role: r, p_reason: reason }),
                              )
                            }
                          />
                        ))}
                      </View>
                    </View>
                  ) : (
                    <Small>Only admins can change roles.</Small>
                  )}
                </View>
              ) : null}
            </View>
          );
        })}
        {list.loaded && !list.data?.length ? <Empty icon="users" title={search ? 'No one matches that name' : 'No members yet'} /> : null}
      </View>

      {total > PAGE ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Button label="Previous" kind="secondary" disabled={page === 0} style={{ height: 38, paddingHorizontal: 14 }} onPress={() => setPage(page - 1)} />
          <Small>
            Page {page + 1} of {Math.ceil(total / PAGE)}
          </Small>
          <Button label="Next" kind="secondary" disabled={(page + 1) * PAGE >= total} style={{ height: 38, paddingHorizontal: 14 }} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}
    </DashPage>
  );
}
