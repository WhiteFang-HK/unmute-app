-- 0015 Privacy notice and Terms (Privacy sprint, US-PRIV-01).
-- Records which version of the Terms and the Privacy notice each member accepted, and when.
-- The current versions live in app_settings.policy_versions; when either changes, members
-- are asked to read and accept again before going on.

update public.app_settings
   set value = value || '{"terms": "1.0", "privacy": "1.0"}'::jsonb
 where key = 'policy_versions';
insert into public.app_settings (key, value)
values ('policy_versions', '{"terms": "1.0", "privacy": "1.0", "dating": "v1.0"}')
on conflict (key) do nothing;

create table if not exists public.legal_acceptances (
  id              bigserial primary key,
  user_id         uuid not null references auth.users (id) on delete cascade,
  terms_version   text not null check (char_length(terms_version) <= 20),
  privacy_version text not null check (char_length(privacy_version) <= 20),
  accepted_at     timestamptz not null default now()
);
create index if not exists legal_acceptances_user_idx on public.legal_acceptances (user_id, accepted_at desc);
alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from anon, authenticated;
revoke all on sequence public.legal_acceptances_id_seq from anon, authenticated;
-- Members can read their own history; only accept_legal writes.
grant select on public.legal_acceptances to authenticated;
drop policy if exists legal_acceptances_own on public.legal_acceptances;
create policy legal_acceptances_own on public.legal_acceptances
  for select to authenticated using (user_id = auth.uid());

-- Current versions, and whether I have accepted them.
create or replace function public.my_legal_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  cur jsonb;
  mine record;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  select value into cur from app_settings where key = 'policy_versions';
  select terms_version, privacy_version, accepted_at into mine
    from legal_acceptances where user_id = uid order by accepted_at desc, id desc limit 1;
  return jsonb_build_object(
    'terms', cur ->> 'terms',
    'privacy', cur ->> 'privacy',
    'accepted_terms', mine.terms_version,
    'accepted_privacy', mine.privacy_version,
    'accepted_at', mine.accepted_at,
    'up_to_date', mine.terms_version is not distinct from cur ->> 'terms'
                  and mine.privacy_version is not distinct from cur ->> 'privacy'
                  and mine.terms_version is not null);
end $$;

-- Accept the versions the member was shown. Refused if they are not the current ones,
-- so nobody is recorded as accepting text they never saw.
create or replace function public.accept_legal(p_terms text, p_privacy text)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  cur jsonb;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  select value into cur from app_settings where key = 'policy_versions';
  if p_terms is distinct from cur ->> 'terms' or p_privacy is distinct from cur ->> 'privacy' then
    raise exception 'POLICY_CHANGED';
  end if;
  -- Already accepted these versions: nothing new to record.
  if exists (select 1 from legal_acceptances
              where user_id = uid and terms_version = p_terms and privacy_version = p_privacy) then
    return;
  end if;
  insert into legal_acceptances (user_id, terms_version, privacy_version) values (uid, p_terms, p_privacy);
end $$;

revoke all on function public.my_legal_status(), public.accept_legal(text, text) from public, anon;
grant execute on function public.my_legal_status(), public.accept_legal(text, text) to authenticated;
