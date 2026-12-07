-- 0005 — S3: friend filters (US-M09-02), withdraw / friends list / disconnect (US-M10-02),
-- dating preferences (US-M11-02), matches list (US-M12-03), profile photos (US-M03-04).
-- Safe to run more than once.

-- ── Profile fields ──────────────────────────────────────────────────────────
alter table public.profiles add column if not exists photo_path text;
alter table public.profiles add column if not exists photo_visibility text not null default 'members';
alter table public.profiles add column if not exists dating_intent text;
do $$ begin
  alter table public.profiles add constraint profiles_photo_visibility_check
    check (photo_visibility in ('members', 'connections'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_dating_intent_check
    check (dating_intent is null or dating_intent in ('friendship_first', 'long_term', 'open'));
exception when duplicate_object then null; end $$;
-- photo_path is set only through set_photo(); the other two members change themselves.
grant update (photo_visibility, dating_intent) on public.profiles to authenticated;

-- Friendships that were ended by "Disconnect"
alter table public.friend_requests drop constraint if exists friend_requests_status_check;
alter table public.friend_requests add constraint friend_requests_status_check
  check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'ended'));

-- ── Discovery filters and dating preferences ───────────────────────────────
create table if not exists public.discovery_prefs (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  friend_age_min int check (friend_age_min is null or (friend_age_min between 30 and 70 and friend_age_min % 5 = 0)),
  friend_age_max int check (friend_age_max is null or (friend_age_max between 35 and 70 and friend_age_max % 5 = 0)),
  friend_cities text[],
  friend_language text check (friend_language is null or friend_language in ('en', 'hi')),
  dating_age_min int check (dating_age_min is null or (dating_age_min between 30 and 70 and dating_age_min % 5 = 0)),
  dating_age_max int check (dating_age_max is null or (dating_age_max between 35 and 70 and dating_age_max % 5 = 0)),
  dating_cities text[],
  updated_at timestamptz not null default now(),
  check (friend_age_min is null or friend_age_max is null or friend_age_min < friend_age_max),
  check (dating_age_min is null or dating_age_max is null or dating_age_min < dating_age_max)
);
alter table public.discovery_prefs enable row level security;
revoke all on public.discovery_prefs from anon, authenticated;
grant select, insert, update, delete on public.discovery_prefs to authenticated;
drop policy if exists prefs_own_discovery on public.discovery_prefs;
create policy prefs_own_discovery on public.discovery_prefs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- Age in whole years from the private date of birth (never returned to members).
create or replace function public.age_of(p uuid) returns int
language sql stable security definer set search_path = public as $$
  select extract(year from age(current_date, dob))::int from private_details where user_id = p;
$$;

-- Inside a 5-year band? null bounds mean "any".
create or replace function public.in_band(p_age int, p_min int, p_max int) returns boolean
language sql immutable as $$
  select (p_min is null or (p_age is not null and p_age >= p_min))
     and (p_max is null or (p_age is not null and p_age < p_max));
$$;

create or replace function public.in_cities(p_city text, p_cities text[]) returns boolean
language sql immutable as $$
  select p_cities is null or cardinality(p_cities) = 0 or p_city = any (p_cities);
$$;

-- Friends (accepted request) or an active dating match.
create or replace function public.are_connected(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friend_requests
                 where status = 'accepted' and ((from_id = a and to_id = b) or (from_id = b and to_id = a)))
      or exists (select 1 from matches
                 where active and user_a = least(a, b) and user_b = greatest(a, b));
$$;

-- The owner's photo path if the viewer may see it, else null.
create or replace function public.visible_photo(p_owner uuid, p_viewer uuid) returns text
language sql stable security definer set search_path = public as $$
  select p.photo_path from profiles p
  where p.id = p_owner and p.photo_path is not null
    and (p_owner = p_viewer
         or (exists (select 1 from profiles v where v.id = p_viewer and v.status = 'active')
             and not public.is_blocked(p_owner, p_viewer)
             and (p.photo_visibility = 'members' or public.are_connected(p_owner, p_viewer))));
$$;

-- Storage read rule: may the signed-in member open this photo file?
create or replace function public.photo_object_visible(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_name, '/', 1) = auth.uid()::text
      or exists (select 1 from profiles p
                 where p.photo_path = p_name and public.visible_photo(p.id, auth.uid()) is not null);
$$;

-- ── Photos ──────────────────────────────────────────────────────────────────
create or replace function public.set_photo(p_path text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_path is not null and p_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9._-]{1,80}$') then
    raise exception 'BAD_PATH';
  end if;
  update profiles set photo_path = p_path where id = auth.uid();
end;
$$;

create or replace function public.admin_remove_photo(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'NOT_STAFF'; end if;
  update profiles set photo_path = null where id = p_user;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'photo:removed', p_user::text, p_reason);
end;
$$;

-- Private bucket for profile photos (Supabase only; skipped where storage doesn't exist).
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set public = false, file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
  execute 'drop policy if exists avatars_owner_write on storage.objects';
  execute $p$create policy avatars_owner_write on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists avatars_owner_update on storage.objects';
  execute $p$create policy avatars_owner_update on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists avatars_owner_delete on storage.objects';
  execute $p$create policy avatars_owner_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists avatars_read on storage.objects';
  execute $p$create policy avatars_read on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and public.photo_object_visible(name))$p$;
end $$;

-- ── Friend suggestions with filters (US-M09-02) ─────────────────────────────
drop function if exists public.friend_suggestions(int);
create or replace function public.friend_suggestions(p_limit int default 20)
returns table (id uuid, display_name text, age_range text, city text, bio text,
               shared_count int, interests text[], photo_path text)
language sql stable security definer set search_path = public as $$
  with f as (select * from discovery_prefs where user_id = auth.uid())
  select p.id, p.display_name, p.public_age_range, p.public_city, p.bio,
         (select count(*)::int from profile_interests a join profile_interests b
            on a.interest_id = b.interest_id and b.user_id = auth.uid() where a.user_id = p.id),
         array(select i.name from profile_interests pi join interests i on i.id = pi.interest_id
               where pi.user_id = p.id order by i.name),
         public.visible_photo(p.id, auth.uid())
  from profiles p
  left join f on true
  where p.id <> auth.uid()
    and p.friendship_on and not p.discovery_paused
    and p.status = 'active' and p.onboarding_step = 'done'
    and not public.is_blocked(auth.uid(), p.id)
    and not exists (select 1 from friend_requests r
                    where (r.from_id = auth.uid() and r.to_id = p.id)
                       or (r.from_id = p.id and r.to_id = auth.uid()))
    and exists (select 1 from profiles me where me.id = auth.uid() and me.friendship_on)
    and public.in_band(public.age_of(p.id), f.friend_age_min, f.friend_age_max)
    and public.in_cities(p.city, f.friend_cities)
    and (f.friend_language is null or p.language = f.friend_language)
  order by 6 desc, p.created_at desc
  limit greatest(1, least(p_limit, 50));
$$;

-- ── Dating suggestions with two-way preferences (US-M11-02) ────────────────
drop function if exists public.dating_suggestions(int);
create or replace function public.dating_suggestions(p_limit int default 20)
returns table (id uuid, display_name text, age_range text, city text, bio text,
               interests text[], intent text, photo_path text)
language sql stable security definer set search_path = public as $$
  with mine as (select d.* from discovery_prefs d where d.user_id = auth.uid()),
       me as (select pr.id, pr.city, public.age_of(pr.id) as age from profiles pr where pr.id = auth.uid())
  select p.id, p.display_name, p.public_age_range, p.public_city, p.bio,
         array(select i.name from profile_interests pi join interests i on i.id = pi.interest_id
               where pi.user_id = p.id order by i.name),
         p.dating_intent,
         public.visible_photo(p.id, auth.uid())
  from profiles p
  cross join me
  left join mine on true
  left join discovery_prefs theirs on theirs.user_id = p.id
  where p.id <> auth.uid()
    and p.dating_on and not p.discovery_paused
    and p.status = 'active' and p.onboarding_step = 'done'
    and not public.is_blocked(auth.uid(), p.id)
    and not exists (select 1 from dating_likes l where l.from_id = auth.uid() and l.to_id = p.id)
    and not exists (select 1 from matches m where m.user_a = least(auth.uid(), p.id) and m.user_b = greatest(auth.uid(), p.id))
    and exists (select 1 from profiles x where x.id = auth.uid() and x.dating_on)
    -- they fit my preferences
    and public.in_band(public.age_of(p.id), mine.dating_age_min, mine.dating_age_max)
    and public.in_cities(p.city, mine.dating_cities)
    -- and I fit theirs
    and public.in_band(me.age, theirs.dating_age_min, theirs.dating_age_max)
    and public.in_cities(me.city, theirs.dating_cities)
  order by p.created_at desc
  limit greatest(1, least(p_limit, 50));
$$;

-- ── Requests, friends, disconnect (US-M10-02) ──────────────────────────────
create or replace function public.my_incoming_requests()
returns table (id uuid, from_id uuid, display_name text, age_range text, city text,
               note text, created_at timestamptz, photo_path text)
language sql stable security definer set search_path = public as $$
  select r.id, p.id, p.display_name, p.public_age_range, p.public_city, r.note, r.created_at,
         public.visible_photo(p.id, auth.uid())
  from friend_requests r join profiles p on p.id = r.from_id
  where r.to_id = auth.uid() and r.status = 'pending' and not public.is_blocked(auth.uid(), p.id)
  order by r.created_at desc;
$$;

create or replace function public.my_sent_requests()
returns table (id uuid, to_id uuid, display_name text, age_range text, city text,
               note text, created_at timestamptz, photo_path text)
language sql stable security definer set search_path = public as $$
  select r.id, p.id, p.display_name, p.public_age_range, p.public_city, r.note, r.created_at,
         public.visible_photo(p.id, auth.uid())
  from friend_requests r join profiles p on p.id = r.to_id
  where r.from_id = auth.uid() and r.status = 'pending' and not public.is_blocked(auth.uid(), p.id)
  order by r.created_at desc;
$$;

-- Withdrawing deletes the request, so that person can show up in suggestions again.
create or replace function public.withdraw_friend_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from friend_requests where id = p_request and from_id = auth.uid() and status = 'pending';
  if not found then raise exception 'NO_REQUEST'; end if;
end;
$$;

-- The friend chat between two people (the newest active one).
create or replace function public.friend_conversation(a uuid, b uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from conversations c
  where c.kind = 'friend' and c.active
    and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = a)
    and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = b)
  order by c.created_at desc limit 1;
$$;

create or replace function public.my_friends()
returns table (friend_id uuid, display_name text, age_range text, city text,
               photo_path text, conversation_id uuid, since timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.public_age_range, p.public_city,
         public.visible_photo(p.id, auth.uid()),
         public.friend_conversation(auth.uid(), p.id),
         r.created_at
  from friend_requests r
  join profiles p on p.id = case when r.from_id = auth.uid() then r.to_id else r.from_id end
  where r.status = 'accepted' and auth.uid() in (r.from_id, r.to_id)
    and not public.is_blocked(auth.uid(), p.id)
  order by p.display_name;
$$;

-- Ends the friendship for both people; the other person isn't notified.
create or replace function public.disconnect_friend(p_friend uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update friend_requests set status = 'ended'
    where status = 'accepted'
      and ((from_id = auth.uid() and to_id = p_friend) or (from_id = p_friend and to_id = auth.uid()));
  if not found then raise exception 'NOT_FRIENDS'; end if;
  update conversations c set active = false
    where c.kind = 'friend' and c.active
      and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = auth.uid())
      and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = p_friend);
end;
$$;

-- ── Matches list (US-M12-03) ────────────────────────────────────────────────
create or replace function public.my_matches()
returns table (match_id uuid, other_id uuid, display_name text, photo_path text,
               conversation_id uuid, last_body text, last_at timestamptz, unread boolean)
language sql stable security definer set search_path = public as $$
  select m.id, p.id, p.display_name, public.visible_photo(p.id, auth.uid()), m.conversation_id,
         lm.body, coalesce(lm.created_at, m.created_at),
         coalesce(lm.sender_id <> auth.uid() and lm.created_at > cm.last_read_at, false)
  from matches m
  join profiles p on p.id = case when m.user_a = auth.uid() then m.user_b else m.user_a end
  left join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = auth.uid()
  left join lateral (select body, created_at, sender_id from messages
                     where conversation_id = m.conversation_id order by created_at desc limit 1) lm on true
  where m.active and auth.uid() in (m.user_a, m.user_b)
    and not public.is_blocked(auth.uid(), p.id)
  order by coalesce(lm.created_at, m.created_at) desc;
$$;

-- Preview shows my photo too.
drop function if exists public.my_public_card();
create or replace function public.my_public_card()
returns table (display_name text, age_range text, city text, bio text, interests text[],
               photo_path text, photo_visibility text, dating_intent text)
language sql stable security definer set search_path = public as $$
  select p.display_name, p.public_age_range, p.public_city, p.bio,
         array(select i.name from profile_interests pi join interests i on i.id = pi.interest_id
               where pi.user_id = p.id order by i.name),
         p.photo_path, p.photo_visibility, p.dating_intent
  from profiles p where p.id = auth.uid();
$$;

-- ── Permissions ─────────────────────────────────────────────────────────────
revoke execute on function public.age_of(uuid), public.are_connected(uuid, uuid),
  public.visible_photo(uuid, uuid), public.friend_conversation(uuid, uuid)
  from public, anon, authenticated;
-- the storage read rule runs as the signed-in member
revoke execute on function public.photo_object_visible(text) from public, anon;
grant execute on function public.photo_object_visible(text) to authenticated;
revoke execute on function public.set_photo(text), public.admin_remove_photo(uuid, text),
  public.friend_suggestions(int), public.dating_suggestions(int), public.my_incoming_requests(),
  public.my_sent_requests(), public.withdraw_friend_request(uuid), public.my_friends(),
  public.disconnect_friend(uuid), public.my_matches(), public.my_public_card()
  from public, anon;
grant execute on function public.set_photo(text), public.admin_remove_photo(uuid, text),
  public.friend_suggestions(int), public.dating_suggestions(int), public.my_incoming_requests(),
  public.my_sent_requests(), public.withdraw_friend_request(uuid), public.my_friends(),
  public.disconnect_friend(uuid), public.my_matches(), public.my_public_card()
  to authenticated;
